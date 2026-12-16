// Renders a confirmation email template (lib/confirmation-starter, or a show's
// own text) to the plain email shell and its plain-text part.
//
// The markup, kept small because it's typed in a textarea:
//   blank line = new paragraph; **bold**; "- " lines = a list;
//   _a whole paragraph_ = fine print; {placeholder} = filled in per person;
//   {flyer} and {… button} on their own line = the picture / a button.
// An unknown {placeholder} is left as typed, so the preview shows the typo.

import {
  emailButton, emailImage, emailLink, emailList, emailP, emailSmall, emailTextFooter, escapeEmail,
} from './email-layout.ts';

export type ConfirmationVars = {
  /** {name}, {show}, {date}… An empty value prints as TBA. */
  text: Record<string, string | null | undefined>;
  /** {donate button}…: left out of the email when there's no link. */
  buttons: Record<string, { href: string | null | undefined; label: string; textLabel: string }>;
  flyer?: { src: string; alt: string } | null;
};

const TOKEN_RE = /\{([a-z ]+)\}/gi;
const BOLD_RE = /\*\*([\s\S]+?)\*\*/g;
const keyOf = (raw: string) => raw.trim().toLowerCase();

/** Fill the placeholders. One pass, so a value containing braces stays as is. */
function fill(source: string, vars: ConfirmationVars, as: 'html' | 'text'): string {
  return source.replace(TOKEN_RE, (whole, raw: string) => {
    const key = keyOf(raw);
    if (Object.hasOwn(vars.text, key)) {
      const value = vars.text[key]?.trim() || 'TBA';
      return as === 'html' ? escapeEmail(value) : value;
    }
    if (Object.hasOwn(vars.buttons, key)) {
      const { href, label, textLabel } = vars.buttons[key];
      if (!href) return '';
      return as === 'html' ? emailLink(href, escapeEmail(label)) : `${textLabel}: ${href}`;
    }
    // The flyer only works on its own line.
    return key === 'flyer' ? '' : whole;
  });
}

// Escaped and bolded before filling, so a guest's or show's name is never markup.
const inlineHtml = (source: string, vars: ConfirmationVars) =>
  fill(escapeEmail(source).replace(BOLD_RE, '<strong>$1</strong>'), vars, 'html');

export function renderConfirmationSubject(template: string, vars: ConfirmationVars): string {
  return fill(template, vars, 'text').replace(/\s+/g, ' ').trim();
}

export function renderConfirmationBody(template: string, vars: ConfirmationVars): { html: string; text: string } {
  const paragraphs = template.replace(/\r\n?/g, '\n').trim().split(/\n[^\S\n]*(?:\n[^\S\n]*)+/);
  let html = '';
  const texts: string[] = [];

  for (const paragraph of paragraphs) {
    const fine = /^_([\s\S]+)_$/.exec(paragraph.trim());
    if (fine) {
      html += emailSmall(`<em>${inlineHtml(fine[1], vars).replace(/\n/g, '<br>')}</em>`);
      texts.push(fill(fine[1].replace(BOLD_RE, '$1'), vars, 'text'));
      continue;
    }

    const textLines: string[] = [];
    let prose: string[] = [];
    let items: string[] = [];
    const flushProse = (beforeList = false) => {
      if (prose.length) html += emailP(prose.map((l) => inlineHtml(l, vars)).join('<br>'), beforeList ? 'margin-bottom:8px;' : '');
      prose = [];
    };
    const flushList = () => {
      if (items.length) html += emailList(items.map((l) => inlineHtml(l, vars)));
      items = [];
    };

    for (const line of paragraph.split('\n')) {
      const alone = /^\{([a-z ]+)\}$/i.exec(line.trim());
      const key = alone ? keyOf(alone[1]) : '';
      if (key === 'flyer' || Object.hasOwn(vars.buttons, key)) {
        flushProse();
        flushList();
        if (key === 'flyer') {
          if (vars.flyer) html += emailImage(vars.flyer.src, vars.flyer.alt);
        } else {
          const { href, label, textLabel } = vars.buttons[key];
          if (href) {
            html += emailButton(href, escapeEmail(label));
            textLines.push(`${textLabel}: ${href}`);
          }
        }
        continue;
      }
      const item = /^\s*[-•*]\s+(.*)$/.exec(line);
      if (item) {
        flushProse(true);
        items.push(item[1]);
      } else {
        flushList();
        prose.push(line);
      }
      textLines.push(fill((item ? `- ${item[1]}` : line).replace(BOLD_RE, '$1'), vars, 'text'));
    }
    flushProse();
    flushList();
    if (textLines.length) texts.push(textLines.join('\n'));
  }

  return { html, text: texts.join('\n\n') + emailTextFooter() };
}
