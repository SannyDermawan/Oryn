// Export the actual landing template and styles as an offline visual handoff.
import {readFile,writeFile} from 'node:fs/promises';
const root = new URL('../',import.meta.url);
const read = path=>readFile(new URL(path,root),'utf8');
const output={innerHTML:''};
globalThis.document={getElementById:()=>output};
globalThis.location={pathname:'/'};
await import('../web/main.js');
const mark='data:image/svg+xml;base64,'+Buffer.from(await read('web/mark.svg')).toString('base64');
const content=output.innerHTML.replaceAll('src="/assets/mark.svg"','src="'+mark+'"')
 .replaceAll('href="/app','href="http://127.0.0.1:8080/app').replaceAll('href="/"','href="#top"');
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Oryn · Landing preview</title><style>'+(await read('web/style.css'))+(await read('web/landing.css'))+'</style></head><body>'+content+'</body></html>';
await writeFile(new URL('Oryn-preview.html',root),html);
