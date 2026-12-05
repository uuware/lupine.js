export type PropValue = string | number | boolean | null | undefined;
export type EventHandler = (payload?: any) => void;

/**
 * What a platform implements for the renderer (createRenderer). N is an opaque node: an element in a browser, a number
 * on native platforms, an object on a server. The renderer never stores anything on a node.
 */
export interface Host<N> {
  /** parent: where it will go (an svg element in a browser needs it); props: all of them, before they are set */
  createNode(type: string, parent: N, props?: any): N;
  /** Text without an element around it: hosts of html have it. Without it text must be in <Text>. */
  createText?(text: string): N;
  setText?(node: N, text: string): void;
  /** Html as it is (rawHtml): its nodes. parent: where they go (inside an svg element they are svg). */
  createRaw?(html: string, parent: N): N[];
  /** undefined: back to the default */
  setProp(node: N, name: string, value: any): void;
  setStyle(node: N, name: string, value: PropValue): void;
  setEvent(node: N, name: string, handler: EventHandler): void;
  /** Insert, or move if it is already there. Must not remove first: that would drop focus and scroll position. */
  insert(parent: N, child: N, before: N | null): void;
  /** Remove and free the node with everything inside. */
  remove(parent: N, child: N): void;
  /** Remove all that is in the parent (a list that was all of it is cleared): faster than one by one. */
  removeAll?(parent: N): void;
  /** Paint a canvas node; paint is called with a 2D context. */
  draw?(node: N, width: number, height: number, paint: (ctx: any) => void): void;
  /** focus blur scrollTo play pause seek eval ... */
  command?(node: N, name: string, value?: PropValue): void;
  /** where it is: x y in its parent, pageX pageY in the window */
  measure?(node: N): { x: number; y: number; width: number; height: number; pageX: number; pageY: number };
  /** The node is gone: forget its event handlers. Called for nodes with events only. */
  release?(node: N): void;
  /** A style by the width of the window (media()): base, then [the smallest width, value]... Hosts that render a
   * page for a browser have it (css rules); without it the value follows the window as a signal. */
  setMedia?(node: N, name: string, base: PropValue, steps: [number, PropValue][]): void;
  /** An async component: done when its content is in. */
  wait?(done: Promise<void>): void;
  /** What a ref gets. Default: the node. */
  handle?(node: N): any;
  /** The handler of an event as the host gets it; null: no event (native hosts send text that becomes objects). */
  event?(node: N, name: string, handler: EventHandler, props: any): EventHandler | null;
  /** Props that these functions handle (draw of a canvas). They return true if the node has events now. */
  special?: { [name: string]: (node: N, value: any, props: any) => boolean };
  /**
   * The host of the primitives of lupine.native (View, Text ...; their vnodes have native: true) where this host is
   * one of html: on the web both are in one page, in one tree. Inserting and removing are this host's.
   */
  readonly native?: Host<N>;
}
