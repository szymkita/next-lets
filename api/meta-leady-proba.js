// Ręczna próba importu leadów Meta: pokazuje, co automat dodałby do Pipedrive, nic nie zapisuje.
// Wynik bez danych osobowych (id leadów, szans i osób). Wymaga nagłówka
// `Authorization: Bearer <LEADY_PROBA_KLUCZ>`; bez ustawionego klucza zwraca 404.
// Parametr ?proba=1 jest przyjmowany dla porządku — ten adres zawsze działa jako próba.
import { timingSafeEqual } from 'node:crypto';
import { przetworz } from './_meta-leady.js';

export default async function handler(req, res) {
  const klucz = process.env.LEADY_PROBA_KLUCZ || '';
  if (klucz.length < 16) return res.status(404).end();
  const dany = Buffer.from(String(req.headers.authorization || ''));
  const wzor = Buffer.from(`Bearer ${klucz}`);
  if (dany.length !== wzor.length || !timingSafeEqual(dany, wzor)) return res.status(401).json({ blad: 'klucz' });
  try {
    return res.status(200).json(await przetworz({ proba: true }));
  } catch (e) {
    console.error('[meta-leady-proba]', e.message);
    return res.status(500).json({ blad: e.message.slice(0, 300) });
  }
}
