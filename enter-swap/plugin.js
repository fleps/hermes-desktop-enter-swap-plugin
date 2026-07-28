// enter-swap — swap the Hermes Desktop composer's Enter / Shift+Enter roles.
//
//   Enter        → insert a line break (multi-line composing)
//   Shift+Enter  → send the message
//
// Everything else is left alone: mod+Enter still queues a follow-up, the @ / '/'
// completion drawer still takes Enter to pick an item, and IME composition is
// untouched.
//
// HOW IT WORKS, AND WHY IT IS A HACK
// Core marks `composer.send` (enter) and `composer.newline` (shift+enter) as
// read-only in apps/desktop/src/lib/keybinds/actions.ts, and the composer's own
// SDK surface (COMPOSER_AREAS) explicitly only augments the composer — it never
// replaces the submit engine. So there is no supported API for this. A disk
// plugin does run in the renderer realm with full DOM access, so this plugin
// intercepts keydown in the CAPTURE phase before React sees it:
//
//   plain Enter  → swallow + document.execCommand('insertLineBreak')
//   Shift+Enter  → swallow + re-dispatch a synthetic plain Enter, so the app's
//                  own send path runs untouched (queueing, steering, and
//                  drain-queued behaviour all preserved)
//
// It leans on two internal DOM contracts (the `composer-rich-input` and
// `composer-completion-drawer` slot names). If a future release renames them,
// the plugin degrades to doing nothing and you get stock Enter=send back — it
// will never leave the composer broken.

import { host, PALETTE_AREA } from '@hermes/plugin-sdk';

// Primary contract: the composer's rich contentEditable carries this slot name
// (apps/desktop/src/app/chat/composer/rich-editor.ts). If a build renames it,
// the fallback below still finds the editor: any contentEditable living inside
// a composer-* slot. That keeps the plugin working across a rename while never
// touching contentEditables elsewhere in the app.
const EDITOR_SLOT = 'composer-rich-input';
const EDITOR_SELECTOR = `[data-slot="${EDITOR_SLOT}"]`;
const COMPOSER_FALLBACK = '[data-slot^="composer"] [contenteditable="true"]';
const DRAWER_SLOT = 'composer-completion-drawer';
const STORAGE_KEY = 'enabled';

function decide(s) {
  if (s.key !== 'Enter') return 'passthrough';
  if (!s.active) return 'passthrough';
  if (s.composing) return 'passthrough';
  if (s.completionOpen) return 'passthrough';
  if (s.meta || s.ctrl || s.alt) return 'passthrough';
  return s.shift ? 'send' : 'newline';
}

function probe() {
  return {
    completionDrawer: document.querySelectorAll(`[data-slot="${DRAWER_SLOT}"]`).length,
    composerSlots: [...document.querySelectorAll('[data-slot^="composer"]')]
      .map(el => el.dataset.slot)
      .filter((slot, i, all) => all.indexOf(slot) === i),
    editableInComposer: document.querySelectorAll(COMPOSER_FALLBACK).length,
    slotEditor: document.querySelectorAll(EDITOR_SELECTOR).length,
  };
}

export default {
  id: 'enter-swap',
  name: 'Enter / Shift+Enter swap',

  register(ctx) {
    let active = ctx.storage.get(STORAGE_KEY, true) !== false;
    let replaying = false;

    const editorOf = target => {
      if (!target || typeof target.closest !== 'function') return null;

      const bySlot = target.closest(EDITOR_SELECTOR);

      if (bySlot) return bySlot;

      const editable = target.closest('[contenteditable="true"]');

      return editable && editable.closest('[data-slot^="composer"]') ? editable : null;
    };

    const onKeyDown = event => {
      if (replaying) return;

      const editor = editorOf(event.target);

      if (!editor) return;

      const action = decide({
        active,
        alt: event.altKey,
        completionOpen: Boolean(document.querySelector(`[data-slot="${DRAWER_SLOT}"]`)),
        composing: Boolean(event.isComposing || event.nativeEvent?.isComposing),
        ctrl: event.ctrlKey,
        key: event.key,
        meta: event.metaKey,
        shift: event.shiftKey,
      });

      if (action === 'passthrough') return;

      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();

      if (action === 'newline') {
        document.execCommand('insertLineBreak');

        return;
      }

      replaying = true;

      try {
        editor.dispatchEvent(
          new KeyboardEvent('keydown', {
            bubbles: true,
            cancelable: true,
            code: 'Enter',
            composed: true,
            key: 'Enter',
            shiftKey: false,
          }),
        );
      } finally {
        replaying = false;
      }
    };

    document.addEventListener('keydown', onKeyDown, true);

    window.setTimeout(() => {
      const seen = probe();

      console.info('[enter-swap] probe', seen);

      if (!seen.slotEditor && !seen.editableInComposer) {
        host.notify({
          kind: 'warning',
          message:
            'enter-swap: composer editor not found — Enter behaviour left at app default.',
        });
      }
    }, 8000);

    ctx.register({
      id: 'diagnose',
      area: PALETTE_AREA,
      data: {
        id: 'enter-swap.diagnose',
        label: 'Diagnose Enter / Shift+Enter swap',
        keywords: ['enter', 'swap', 'debug', 'diagnose'],
        run: () => {
          const seen = probe();

          console.info('[enter-swap] probe', seen);
          host.notify({
            kind: 'info',
            message: `enter-swap: slot editor ${seen.slotEditor}, composer editables ${seen.editableInComposer}, slots [${seen.composerSlots.join(', ')}]`,
          });
        },
      },
    });

    ctx.register({
      id: 'toggle',
      area: PALETTE_AREA,
      data: {
        id: 'enter-swap.toggle',
        label: 'Toggle Enter / Shift+Enter swap',
        keywords: ['enter', 'shift', 'newline', 'send', 'composer', 'swap'],
        run: () => {
          active = !active;
          ctx.storage.set(STORAGE_KEY, active);
          host.notify({
            kind: 'info',
            message: active
              ? 'Enter = newline, Shift+Enter = send.'
              : 'Back to default: Enter = send, Shift+Enter = newline.',
          });
        },
      },
    });

    return () => document.removeEventListener('keydown', onKeyDown, true);
  },
};
