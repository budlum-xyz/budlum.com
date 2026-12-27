/** Read out of the documents by a plugin in vite.config.ts. */
declare module 'virtual:docs-words' { const speech: import('./lib/docs').Speech; export default speech; }
