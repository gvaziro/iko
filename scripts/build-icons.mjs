// Иконки приложения: Моти на розовом фоне с солнцем. Запускать, только если меняется рисунок.
import sharp from 'sharp';
import { writeFileSync } from 'node:fs';
const line = 'stroke="#7a4058" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
const cat = `<path d="M30 34 31 7c0-4 4-5 7-2l15 12M94 34 93 7c0-4-4-5-7-2L71 17" fill="#fffdf9" ${line}/><path d="M35 25l1-13 9 8ZM89 25l-1-13-9 8Z" fill="#ffc2d0"/>
<path d="M62 15c22 0 36 13 36 30S84 73 62 73 26 62 26 45s14-30 36-30Z" fill="#fffdf9" ${line}/>
<path d="M57 15.2C38 16.500 27 28 26.200 43c10 1 22-4 27-12 3-5 4.500-10 3.800-15.800Z" fill="#f3a95c"/><path d="M75 16.800c12 3.800 21 12.200 22.600 23-8 0-15-3-19-9-3-4-4-9-3.600-14Z" fill="#6b5358"/>
<path d="M43 47c2-6 10-6 12 0M69 47c2-6 10-6 12 0" stroke="#3b2630" stroke-width="3" stroke-linecap="round" fill="none"/><circle cx="39" cy="56" r="4.500" fill="#ffb3c4"/><circle cx="85" cy="56" r="4.500" fill="#ffb3c4"/>
<path d="M59 53h6l-3 3.500Z" fill="#e8718f"/><path d="M62 56.500c0 5-7 6-8 2M62 56.500c0 5 7 6 8 2" stroke="#3b2630" stroke-width="2" stroke-linecap="round" fill="none"/>`;
const make = (s, round) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="${round}" fill="#f9cddc"/><circle cx="60" cy="60" r="${46 * s}" fill="#e8617f"/><g transform="translate(${60 - 62 * s} ${62 - 40 * s}) scale(${s})">${cat}</g></svg>`;
writeFileSync('public/icons/icon.svg', make(1.12, 26));
const png = (svg, size, name) => sharp(Buffer.from(svg), { density: 600 }).resize(size, size).png({ compressionLevel: 9 }).toFile(`public/icons/${name}.png`);
await Promise.all([png(make(1.12, 26), 192, 'icon-192'), png(make(1.12, 26), 512, 'icon-512'), png(make(0.86, 0), 512, 'maskable-512'), png(make(1.06, 0), 180, 'apple-180')]);
