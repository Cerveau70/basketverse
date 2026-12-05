"""Recette R-07 automatisée (cahier des charges §16).

« Une commande de pont non déclarée est rejetée et journalisée ; le même frontend fonctionne en
navigateur avec l'adaptateur de repli. »

Ouvre la page Prototypes J0 › Pont (#/labo/pont), lance la recette intégrée (src/bridge/r07.ts), vérifie le verdict
et la journalisation des rejets dans la console.

  navigateur : npm run build && npx vite preview  puis  python3 scripts/r07_recette.py http://localhost:4173/ [chemin_chrome]
  desktop    : lancer l'application avec lancer-desktop.cmd (outils de développement actifs, port 9222), puis
               python3 scripts/r07_recette.py --cdp http://127.0.0.1:9222
               (le journal des rejets est alors dans ~/.basketverse/logs/bridge-AAAA-MM-JJ.log)
"""
import json
import sys

from playwright.sync_api import sync_playwright

CDP = sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == "--cdp" else None
URL = None if CDP else (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/")
CHROME = None if CDP else (sys.argv[2] if len(sys.argv) > 2 else None)


def main() -> int:
    with sync_playwright() as p:
        if CDP:
            browser = p.chromium.connect_over_cdp(CDP)
            page = browser.contexts[0].pages[0]
            page.evaluate("location.hash = '#/labo/pont'")
        else:
            browser = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()
            page = browser.new_page()
            page.goto(URL + "#/labo/pont")
        warnings: list[str] = []
        page.on("console", lambda m: warnings.append(m.text) if m.type == "warning" else None)
        page.get_by_role("button", name="Lancer la recette R-07").click()
        page.wait_for_selector("[data-testid=r07-verdict]", timeout=30_000)
        verdict = page.inner_text("[data-testid=r07-verdict]")
        rows = page.eval_on_selector_all(
            ".r07__table tbody tr",
            "rs => rs.map(r => ({etape: r.cells[0].innerText, attendu: r.cells[1].innerText, obtenu: r.cells[2].innerText, ok: r.classList.contains('ok')}))",
        )
        runtime = page.inner_text(".facts")
        if not CDP:
            browser.close()

    rejets = [w for w in warnings if "[bridge] commande rejetée" in w]
    print(json.dumps({"environnement": runtime.split("\n")[1] if "\n" in runtime else runtime,
                      "verdict": verdict, "etapes": rows, "rejets_journalises_console": len(rejets)},
                     ensure_ascii=False, indent=1))
    attendus = sum(1 for r in rows if r["attendu"] != "OK")
    ok = verdict.startswith("R-07 réussie") and (CDP is not None or len(rejets) >= attendus)
    print("R-07 :", "VALIDÉE" if ok else "ÉCHEC")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
