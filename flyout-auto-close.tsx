// flyout-auto-close.tsx: close click-opened menus when the mouse leaves them, without annoying anyone.
//
// Why it is built this way: a menu that stays open after you move away feels sticky, but one that closes
// too eagerly is worse. So it only reacts to a real mouse on a hover-capable screen (touch and pen keep
// tap-to-open and tap-outside-to-close), waits a short grace period so the pointer can cross the gap between
// trigger and panel, never closes a menu while a text field or select inside it has focus, ignores the
// "page moved under a still mouse" case, and always supports Escape (returning focus to the trigger) and
// outside press. Built on native <details> elements, so keyboard and screen reader behavior stay native.
"use client";

import { useEffect, useRef, type RefObject } from "react";

/*
 * Click-opened flyout menus close when the mouse moves away from them.
 *
 * - <FlyoutAutoClose /> (mount once in the root layout) covers every open
 *   <details> flyout on the page: one whose panel is absolutely/fixed
 *   positioned, or that carries data-menu. In-flow <details> (FAQs,
 *   accordions) and full-height drawers are left alone. It also closes those
 *   flyouts on an outside press and on Escape.
 * - useHoverClose() does the same for a state-driven (button + panel) menu.
 *
 * Only a real mouse on a hover-capable screen triggers the hover close; touch
 * and pen keep tap-to-open / tap-outside-to-close. A short grace period lets
 * the pointer cross the gap between trigger and panel, and a menu holding a
 * focused text field or select is never closed under the user.
 */
const GRACE_MS = 300;
const FIELD =
  "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]),select,textarea,[contenteditable=true]";

const canHover = () =>
  typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

/** True while the user is typing or picking inside `el` (never close then). */
function busy(el: Element) {
  const a = document.activeElement;
  return !!a && el.contains(a) && a.matches(FIELD);
}

function isFlyout(d: HTMLDetailsElement) {
  if (d.hasAttribute("data-no-autoclose")) return false;
  if (d.hasAttribute("data-menu")) return true;
  for (const c of Array.from(d.children)) {
    if (c.tagName === "SUMMARY") continue;
    const pos = getComputedStyle(c).position;
    // A positioned panel is a flyout unless it is a full-height drawer or sheet.
    if (pos === "absolute" || pos === "fixed") return c.getBoundingClientRect().height < window.innerHeight * 0.7;
  }
  return false;
}

export function FlyoutAutoClose() {
  useEffect(() => {
    const timers = new Map<HTMLDetailsElement, number>();
    const openFlyouts = () =>
      Array.from(document.querySelectorAll<HTMLDetailsElement>("details[open]")).filter(isFlyout);
    const cancel = (d: HTMLDetailsElement) => {
      window.clearTimeout(timers.get(d));
      timers.delete(d);
    };
    const close = (d: HTMLDetailsElement) => {
      cancel(d);
      d.open = false;
    };

    // Pointer is now over `target` (null = it left the window).
    let last: { target: Node | null; x?: number; y?: number } | null = null;
    const track = (target: Node | null, e: { pointerType: string; clientX?: number; clientY?: number }) => {
      if (e.pointerType !== "mouse" || !canHover()) return;
      const prev = last;
      // Same spot as the last event: the page moved under a still mouse (a setting re-flowed it), not a mouse-leave.
      const still = !!prev && e.clientX !== undefined && prev.x === e.clientX && prev.y === e.clientY;
      last = { target: still && prev ? prev.target : target, x: e.clientX, y: e.clientY };
      for (const d of openFlyouts()) {
        if (still && prev?.target && d.contains(prev.target)) continue;
        if (target && d.contains(target)) cancel(d);
        else if (!timers.has(d) && !busy(d))
          timers.set(
            d,
            window.setTimeout(() => {
              timers.delete(d);
              if (d.open && !busy(d)) d.open = false;
            }, GRACE_MS),
          );
      }
    };
    const onOver = (e: PointerEvent) => track(e.target as Node, e);
    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) track(null, e);
    };
    const onDown = (e: PointerEvent) => {
      for (const d of openFlyouts()) if (!d.contains(e.target as Node)) close(d);
    };
    // Leaving a text field may free a menu the mouse already left.
    const onFocus = () => {
      if (last) track(last.target, { pointerType: "mouse", clientX: last.x, clientY: last.y });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      for (const d of openFlyouts()) {
        const refocus = d.contains(document.activeElement);
        close(d);
        if (refocus) d.querySelector<HTMLElement>("summary")?.focus();
      }
    };

    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("pointerout", onOut, { passive: true });
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return null;
}

type ElRef = RefObject<HTMLElement | null>;

/**
 * Close a state-driven menu when the mouse leaves it. `refs` is the wrapper
 * holding trigger and panel, or a list (trigger, portalled panel, ...). A
 * transparent click-catcher marked data-scrim counts as outside, except over
 * the trigger.
 */
export function useHoverClose(refs: ElRef | ElRef[], open: boolean, onClose: () => void) {
  const latest = useRef({ refs, onClose });
  useEffect(() => {
    latest.current = { refs, onClose };
  });
  useEffect(() => {
    if (!open || !canHover()) return;
    const els = () => {
      const r = latest.current.refs;
      return (Array.isArray(r) ? r : [r]).map((x) => x.current).filter((x): x is HTMLElement => !!x);
    };
    const anyBusy = () => els().some(busy);
    let t = 0;
    let last: { target: Element | null; x: number; y: number; inside?: boolean } | null = null;
    const track = (target: Element | null, e: { pointerType: string; clientX: number; clientY: number }) => {
      if (e.pointerType !== "mouse") return;
      const prev = last;
      // Same spot as the last event while inside: the page moved under a still mouse (a setting re-flowed it).
      if (prev?.inside && prev.x === e.clientX && prev.y === e.clientY) return;
      last = { target, x: e.clientX, y: e.clientY };
      const list = els();
      if (!list.length) return;
      const trig = list[0].matches("[aria-expanded]") ? list[0] : list[0].querySelector("[aria-expanded]");
      const r = trig?.getBoundingClientRect();
      const onTrigger = !!r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      const inside = !!target && !target.closest("[data-scrim]") && list.some((el) => el.contains(target));
      last.inside = onTrigger || inside;
      if (onTrigger || inside) {
        window.clearTimeout(t);
        t = 0;
      } else if (!t && !anyBusy()) {
        t = window.setTimeout(() => {
          t = 0;
          if (!anyBusy()) latest.current.onClose();
        }, GRACE_MS);
      }
    };
    const onOver = (e: PointerEvent) => track(e.target as Element, e);
    const onOut = (e: PointerEvent) => {
      if (!e.relatedTarget) track(null, e);
    };
    const onFocus = () => {
      if (last) track(last.target, { pointerType: "mouse", clientX: last.x, clientY: last.y });
    };
    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("pointerout", onOut, { passive: true });
    document.addEventListener("focusin", onFocus);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onFocus);
    };
  }, [open]);
}
