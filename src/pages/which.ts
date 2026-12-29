/** Which page stands at an address. Each brings its own script and its own styles, so whoever comes for one does not carry the others along. */
export const FILES = { '/': 'Home', '/docs': 'Docs', '/garden': 'GardenPage', '/g': 'GardenPage', '/scan': 'Scan' } as const;
export type Name = (typeof FILES)[keyof typeof FILES] | 'NotFound';
export const pageOf = (path: string): Name => (Object.hasOwn(FILES, path) ? FILES[path as keyof typeof FILES] : 'NotFound');
