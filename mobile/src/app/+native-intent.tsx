// Files and shortcuts come in through Doors.tsx, so the router leaves their addresses alone.
export const redirectSystemPath = ({ path, initial }: { readonly path: string; readonly initial: boolean }): string => (/^file:|^scanlantern:\/\/do\//.test(path) ? (initial ? "/" : "") : path);
