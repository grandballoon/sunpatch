// PROTOTYPE. Chrome's extension API, untyped: @types/chrome is not worth adding for throwaway code.
declare const chrome: any;

declare module '*docs.generated.json' {
  const docs: Record<string, import('./hover-docs').Doc>;
  export default docs;
}

declare module '*samples.generated.json' {
  const samples: { path: string; text: string }[];
  export default samples;
}
