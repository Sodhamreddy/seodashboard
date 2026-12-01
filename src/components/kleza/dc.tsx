'use client';

/**
 * Runtime for the screens imported from the Claude Design canvas.
 *
 * On the canvas, each artboard's script is `class Component extends DCLogic`:
 * a React class component minus render(), whose renderVals() returns
 * everything the markup binds — values, lists and event handlers. Making
 * DCLogic a real React.Component lets those classes run here unchanged, with
 * the same state, setState and lifecycle semantics, so a screen behaves the way
 * it did in Play. The markup is the generated `view.tsx`, which reads the
 * renderVals() result as `V`.
 *
 * Hand-written; scripts/design-import.mjs does not touch this file.
 */
import Link from 'next/link';
import {
  Component,
  type AnchorHTMLAttributes,
  type ComponentType,
  type CSSProperties,
} from 'react';
import { BOARD_ROUTES } from './nav';

/* eslint-disable @typescript-eslint/no-explicit-any */
export class DCLogic extends Component<any, any> {
  renderVals(): Record<string, any> {
    return {};
  }
}

/** A screen: the artboard's logic class, rendering its view. */
export function mountDC(
  Logic: new (props: any) => DCLogic,
  View: ComponentType<{ V: any }>,
  name: string,
) {
  class Screen extends (Logic as typeof DCLogic) {
    static displayName = name;

    render() {
      return <View V={this.renderVals()} />;
    }
  }
  return Screen;
}

/**
 * A style bound to data (`style="{{ b.w }};background:#2563EB"` on the canvas)
 * arrives as CSS text; React wants an object.
 */
export function kzStyle(css: unknown): CSSProperties | undefined {
  if (css == null || css === '') return undefined;
  if (typeof css === 'object') return css as CSSProperties;
  const out: Record<string, string> = {};
  for (const decl of String(css).split(';')) {
    const colon = decl.indexOf(':');
    if (colon < 0) continue;
    const prop = decl.slice(0, colon).trim();
    const value = decl.slice(colon + 1).trim();
    if (!prop || !value) continue;
    const key = prop.startsWith('--')
      ? prop
      : prop.replace(/^-(webkit|moz)-/, (_, v: string) => `${v[0].toUpperCase()}${v.slice(1)}-`)
          .replace(/^-ms-/, 'ms-')
          .replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    // Last declaration wins, at its own position, as in CSS.
    delete out[key];
    out[key] = value;
  }
  return out as CSSProperties;
}

/** An artboard name ("Main.dc.html") as an app route; anything else unchanged. */
export function kzHref(href?: string | null) {
  if (!href) return '#';
  return BOARD_ROUTES[href] ?? href;
}

/** A link whose target was data on the canvas, e.g. a client row's href. */
export function KzA({ href, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  const to = kzHref(href);
  return to.startsWith('/') ? <Link href={to} {...rest} /> : <a href={to} {...rest} />;
}
