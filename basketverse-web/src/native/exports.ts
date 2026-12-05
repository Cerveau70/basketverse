/**
 * Exports image et PDF (phase 5, F-VID-10 capture d'image, R-03 export PDF).
 * Le contenu est produit ici ; l'enregistrement passe par le pont (export.save) : boîte de dialogue
 * native en desktop, téléchargement HTTP dans le navigateur (§8.2).
 */
import { bridge } from '@/bridge/client';
import { BridgeError } from '@/bridge/protocol';

/** Délai d'export : la boîte de dialogue d'enregistrement peut rester ouverte longtemps. */
const EXPORT_TIMEOUT_MS = 10 * 60_000;

/** Nom de fichier accepté par le contrat du pont (ni chemin, ni caractère interdit sous Windows). */
export function safeFileName(name: string): string {
  const clean = name.replace(/[/\\:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120);
  return clean.replace(/^\.+/, '') || 'export';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Lecture impossible'));
    reader.readAsDataURL(blob);
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg', quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Capture impossible'))), type, quality);
  });
}

/** Enregistre ; renvoie le nom du fichier écrit, ou null si l'utilisateur a annulé. */
async function save(type: 'png' | 'pdf', bytes: Blob, name: string): Promise<string | null> {
  try {
    const r = await bridge.call('export.save', { type, payload: await blobToBase64(bytes), suggestedName: safeFileName(name) }, EXPORT_TIMEOUT_MS);
    return r.path;
  } catch (e) {
    if (e instanceof BridgeError && e.code === 'CANCELLED') return null;
    throw e;
  }
}

export async function exportCanvasPng(canvas: HTMLCanvasElement, name: string): Promise<string | null> {
  return save('png', await canvasBlob(canvas, 'image/png'), name);
}

export interface PdfPage {
  title: string;
  /** Lignes d'information sous le titre */
  details?: string[];
  image?: HTMLCanvasElement;
}

export interface PdfDocumentSpec {
  title: string;
  subtitle?: string;
  pages: PdfPage[];
}

/** Construit un PDF A4 paysage (une image par page) ; pdf-lib n'est chargé qu'au premier export. */
export async function buildPdf(spec: PdfDocumentSpec, now = new Date()): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(spec.title);
  pdf.setCreator('BASKETVERSE');
  pdf.setProducer('BASKETVERSE');
  pdf.setCreationDate(now);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  // Les polices standard du PDF ne couvrent que WinAnsi : tout autre caractère est remplacé.
  const text = (font: typeof regular, s: string) =>
    [...s].map((ch) => {
      try {
        font.encodeText(ch);
        return ch;
      } catch {
        return '?';
      }
    }).join('');
  const orange = rgb(1, 0.42, 0.04);
  const ink = rgb(0.07, 0.07, 0.07);
  const muted = rgb(0.4, 0.4, 0.4);
  const stamp = now.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });

  for (const [i, p] of spec.pages.entries()) {
    const page = pdf.addPage([841.89, 595.28]);
    const { width, height } = page.getSize();
    const m = 36;
    page.drawRectangle({ x: 0, y: height - 6, width, height: 6, color: orange });
    page.drawText(text(bold, 'BASKETVERSE'), { x: m, y: height - m - 4, size: 10, font: bold, color: orange });
    page.drawText(text(regular, spec.title), { x: m + 82, y: height - m - 4, size: 10, font: regular, color: muted });
    page.drawText(text(bold, p.title), { x: m, y: height - m - 30, size: 18, font: bold, color: ink });
    let y = height - m - 48;
    for (const d of p.details ?? []) {
      page.drawText(text(regular, d), { x: m, y, size: 10, font: regular, color: muted });
      y -= 14;
    }
    if (p.image) {
      const jpg = await pdf.embedJpg(new Uint8Array(await (await canvasBlob(p.image, 'image/jpeg', 0.92)).arrayBuffer()));
      const boxW = width - 2 * m;
      const boxH = y - m - 24;
      const k = Math.min(boxW / jpg.width, boxH / jpg.height);
      const w = jpg.width * k;
      const h = jpg.height * k;
      page.drawImage(jpg, { x: m + (boxW - w) / 2, y: m + 20 + (boxH - h) / 2, width: w, height: h });
    }
    const footer = `${spec.subtitle ? `${spec.subtitle} · ` : ''}${stamp} · page ${i + 1}/${spec.pages.length}`;
    page.drawText(text(regular, footer), { x: m, y: m - 8, size: 8, font: regular, color: muted });
  }
  return pdf.save();
}

export async function exportPdf(spec: PdfDocumentSpec, name: string): Promise<string | null> {
  const bytes = await buildPdf(spec);
  return save('pdf', new Blob([bytes as BlobPart], { type: 'application/pdf' }), name);
}
