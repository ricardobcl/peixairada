// gjs's own, for tsc: GObject's libraries come from the system, with no types of theirs in node_modules.
declare module 'gi://*' {
  const library: any;
  export default library;
}
declare function print(...words: unknown[]): void;
declare function printerr(...words: unknown[]): void;
declare module 'system' {
  const system: { programArgs: string[]; exit(code: number): never };
  export default system;
}
