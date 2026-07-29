// mammoth's pre-bundled browser build ships no type definitions.
declare module 'mammoth/mammoth.browser' {
  export interface MammothMessage {
    type: 'warning' | 'error';
    message: string;
  }
  export interface MammothResult {
    value: string;
    messages: MammothMessage[];
  }
  export function convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<MammothResult>;
  export function extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<MammothResult>;
}
