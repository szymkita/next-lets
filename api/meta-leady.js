// Co 15 minut, 6:00–22:45 czasu polskiego: nowe leady z formularzy Meta Let's → Pipedrive.
// Prywatna funkcja Vercel Schedules (vercel.json: schedules.meta-leady-pipedrive, wyzwalacz
// schedule/v1beta) — nie ma publicznego adresu, uruchamia ją tylko harmonogram Vercela.
// Na podglądach harmonogram jest domyślnie wyłączony. Logika: api/_meta-leady.js.
// Ręczna próba (bez zapisu): api/meta-leady-proba.js.
import { handleSchedule } from '@vercel/schedules';
import { przetworz } from './_meta-leady.js';

export const POST = handleSchedule(async (meta) => {
  // Po przerwie Vercel doręcza zaległe uruchomienia naraz; każde i tak bierze okno 2 dni,
  // więc stare pomijamy, żeby nie biegły równolegle.
  const spoznienie = Date.now() - meta.scheduledAt.getTime();
  if (spoznienie > 10 * 60 * 1000) {
    console.log(`[meta-leady] pomijam zaległe uruchomienie ${meta.executionId} (${Math.round(spoznienie / 60000)} min)`);
    return;
  }
  await przetworz({ proba: false });
});
