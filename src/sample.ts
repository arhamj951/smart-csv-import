export const SAMPLE_NAME = 'customers-export.csv';
const HEADER = 'Given name;Family;Contact e-mail;Mobile no.;Employer / Org;What they do;Country;Customer since;Notes';
export const SAMPLE = `${HEADER}
Amira;Haddad;amira.haddad@northwind.io;+44 7700 900123;Northwind Studio;Head of Design;United Kingdom;14/02/2023;Met at a conference
Tomás;Reyes;TOMAS@REYES.DEV;(555) 010-4477;Reyes Dev;Founder;Mexico;2023-07-09;
Lena;Vogel;lena.vogel@example;0151 2345 6789;Kiefer & Sohn;Operations lead;Germany;3 Mar 2024;"Prefers email; no calls"
KWAME;MENSAH;kwame@mensah-farms.com;+233 24 555 0101;Mensah Farms;Owner;Ghana;31/04/2024;
Priya;Nair;;+91 98450 12345;Lotus Health Foods;Marketing manager;India;June 18, 2024;"Asked for a demo.
Call after 3pm"
Sam;Okafor;sam.okafor@brightpath.org;12;Brightpath;Programme director;Nigeria;2024-11-02;
Mei;Lin;mei.lin@paperkite.co;+65 8123 4567;Paper Kite;Product designer;Singapore;05/01/2025;Referred by Amira
jonas;berg;  jonas@fjordworks.no ;+47 22 55 01 01;Fjordworks;  Carpenter;Norway;03/04/2026;
Mei;Lin;mei.lin@paperkite.co;+65 8123 4567;Paper Kite;Product designer;Singapore;05/01/2025;Referred by Amira
Rosa;Marín;rosa@marin.studio;+34 (0)91 555 0188;Marín Studio;Photographer;Spain;22/09/2025;
`;

const FIRST = ['Amira', 'Tomás', 'Lena', 'Kwame', 'Priya', 'Sam', 'Mei', 'Jonas', 'Rosa', 'Idris', 'Chloé', 'Yuki'];
const LAST = ['Haddad', 'Reyes', 'Vogel', 'Mensah', 'Nair', 'Okafor', 'Lin', 'Berg', 'Marín', 'Khan', 'Dubois', 'Sato', 'Novak'];
const WORK = ['Northwind Studio', 'Reyes Dev', 'Kiefer & Sohn', 'Mensah Farms', 'Lotus Health Foods', 'Brightpath', 'Paper Kite'];
const ROLES = ['Designer', 'Founder', 'Operations lead', 'Owner', 'Marketing manager'];
const PLACES = ['United Kingdom', 'Mexico', 'Germany', 'Ghana', 'India', 'Nigeria', 'Singapore', 'Norway', 'Spain'];
const two = (n: number) => String(n).padStart(2, '0');

/** A long made-up file with the same kinds of mess, always the same for the same size. */
export function bigSample(count: number): string {
  const lines = [HEADER];
  for (let i = 0; i < count; i++) {
    if (i % 500 === 499) { lines.push(lines[lines.length - 3]!); continue; }
    const first = FIRST[i % FIRST.length]!;
    const last = LAST[(i * 5) % LAST.length]!;
    const plain = `${first}.${last}`.normalize('NFD').replace(/[^\w.]/g, '');
    const email = i % 97 === 0 ? `${plain}${i}@example` : i % 11 === 0 ? `${plain}${i}@EXAMPLE.COM` : `${plain.toLowerCase()}${i}@example.com`;
    const [y, m, d] = [2019 + (i % 7), 1 + (i % 12), 1 + ((i * 7) % 28)];
    const date = i % 3 === 0 ? `${two(d)}/${two(m)}/${y}` : `${y}-${two(m)}-${two(d)}`;
    const phone = i % 151 === 0 ? String(i % 100) : `+44 7700 900${String(i % 1000).padStart(3, '0')}`;
    lines.push([i % 13 === 0 ? first.toUpperCase() : first, i % 17 === 0 ? ` ${last} ` : last, email, phone, WORK[i % WORK.length], ROLES[i % ROLES.length], PLACES[i % PLACES.length], date, ''].join(';'));
  }
  return lines.join('\n');
}
