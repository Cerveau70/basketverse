/**
 * Groupe de boutons radio au clavier, selon le motif ARIA « radio group » (NF-07) : un seul arrêt de
 * tabulation (l'option cochée, sinon la première), les flèches déplacent et sélectionnent, Début/Fin
 * vont aux extrémités. À étaler sur l'élément role="radiogroup" : `<div role="radiogroup" {...radioGroup}>`.
 */
import type { KeyboardEvent } from 'react';

const radios = (group: Element) =>
  [...group.querySelectorAll<HTMLElement>('[role="radio"]')].filter((r) => !r.hasAttribute('disabled') && r.closest('[role="radiogroup"]') === group);

/** Tabulation itinérante : seule l'option cochée (ou la première) est atteignable par Tab. */
export function syncRovingTabIndex(group: Element): void {
  const list = radios(group);
  const checked = list.find((r) => r.getAttribute('aria-checked') === 'true') ?? list[0];
  for (const r of list) {
    const t = r === checked ? '0' : '-1';
    if (r.getAttribute('tabindex') !== t) r.setAttribute('tabindex', t);
  }
}

/** Touche dans le groupe : option suivante ou précédente, sélectionnée en même temps qu'elle reçoit le focus. */
export function radioKeys(e: KeyboardEvent<HTMLElement>): void {
  const list = radios(e.currentTarget);
  const i = list.indexOf(document.activeElement as HTMLElement);
  if (i < 0 || list.length === 0) return;
  const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: list.length - 1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  const next = list[(to + list.length) % list.length];
  next?.focus();
  next?.click();
}

/** Référence : tient la tabulation à jour quand la sélection change (y compris de l'extérieur). */
export function rovingRef(group: HTMLElement | null): (() => void) | void {
  if (!group || typeof MutationObserver === 'undefined') return;
  syncRovingTabIndex(group);
  const mo = new MutationObserver(() => syncRovingTabIndex(group));
  mo.observe(group, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-checked', 'disabled'] });
  return () => mo.disconnect();
}

export const radioGroup = { ref: rovingRef, onKeyDown: radioKeys } as const;
