'use client';

/**
 * An email list field. Each address turns into a chip once it is followed by a
 * comma, space, semicolon or Enter, or when the field loses focus; a pasted
 * list splits the same way. × removes a chip, Backspace in the empty box puts
 * the last one back into the box for editing, and invalid addresses show red.
 *
 * The value stays the plain typed string ("a@x.com, b@y.com, c@z"), so a
 * half-typed last address is still sent, and the API parses it as before.
 */
import { useId, useRef } from 'react';
import { formatEmails, invalidEmails, parseEmails } from '@/lib/kleza/emails';

const ENDS_WITH_SEPARATOR = /[\s,;]$/;

/** The field's value for a saved list: every address a chip, nothing half-typed. */
export function toEmailValue(list: string | string[]): string {
  const emails = parseEmails(list);
  return emails.length ? `${formatEmails(emails)}, ` : '';
}

function split(value: string) {
  const parts = value.split(/[\s,;]+/);
  const draft = value === '' || ENDS_WITH_SEPARATOR.test(value) ? '' : (parts.pop() ?? '');
  return { chips: parseEmails(parts), draft };
}

export function KzEmailField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { chips, draft } = split(value);
  const bad = new Set(invalidEmails(chips));

  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      <div className="em-box" onClick={() => input.current?.focus()}>
        {chips.map((email) => (
          <span key={email} className={bad.has(email) ? 'em-chip bad' : 'em-chip'} title={bad.has(email) ? 'Not a valid email address' : email}>
            {email}
            <button
              type="button"
              aria-label={`Remove ${email}`}
              onClick={(event) => {
                event.stopPropagation();
                onChange(toEmailValue(chips.filter((chip) => chip !== email)) + draft);
              }}
            >
              ×
            </button>
          </span>
        ))}
        <input
          ref={input}
          id={id}
          type="text"
          inputMode="email"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          placeholder={chips.length ? '' : placeholder}
          onChange={(event) => onChange(toEmailValue(chips) + event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (draft) onChange(toEmailValue([...chips, draft]));
            } else if (event.key === 'Backspace' && !draft && chips.length) {
              event.preventDefault();
              onChange(toEmailValue(chips.slice(0, -1)) + chips[chips.length - 1]);
            }
          }}
          onBlur={() => {
            if (draft) onChange(toEmailValue([...chips, draft]));
          }}
        />
      </div>
      {bad.size > 0 ? (
        <span className="em-hint bad">Not a valid address: {[...bad].join(', ')}</span>
      ) : (
        <span className="em-hint">Separate several with a comma, space or Enter</span>
      )}
    </div>
  );
}
