// Płynne wyciszanie końcówki utworu.
//
// Hook track:timeupdate przychodzi raz na sekundę (limit hosta), więc
// wyciszanie ma ~1 s zgrubności — wystarczająco, by zniknął nagły skok
// głośności na ostatnich sekundach. Głośność wraca w hooku track:play,
// czyli zanim zacznie grać następny utwór.
//
// Głośność sprzed fade'u zapisujemy w storage, zanim ją obniżymy: jeśli
// aplikacja zostanie zamknięta albo ubita w trakcie wyciszania, app:start
// przywraca zapisaną wartość. Wpis ma datę i wygasa, żeby stary stan nie
// nadpisał głośności ustawionej długo później.

var KEY = 'fadeState';
var MAX_RESTORE_AGE_MS = 24 * 60 * 60 * 1000;

var fadeFrom = null;
var lastPosition = -1;
var starting = false;
var epoch = 0;

function seconds() {
  return api.settings
    .get('fadeSeconds')
    .then(function (value) {
      return typeof value === 'number' && isFinite(value) ? value : 8;
    })
    .catch(function () {
      return 8;
    });
}

function volumeNow() {
  return api
    .query('player:status')
    .then(function (status) {
      return typeof status.volume === 'number' ? status.volume : null;
    })
    .catch(function () {
      return null;
    });
}

function persist(from) {
  return api.storage.set(KEY, { from: from, at: Date.now() }).catch(function () {});
}

function clearPersisted() {
  return api.storage.remove(KEY).catch(function () {});
}

function restore() {
  epoch++;
  starting = false;
  if (fadeFrom === null) return Promise.resolve();
  var target = fadeFrom;
  fadeFrom = null;
  return Promise.all([
    api.action('player:setVolume', { volume: target }).catch(function () {}),
    clearPersisted()
  ]).then(function () {});
}

// Po restarcie/ubiciu aplikacji w trakcie fade'u zapisana głośność wciąż
// czeka; przywracamy ją, zanim użytkownik zdąży się zdziwić ciszą.
api.on('app:start', function () {
  return api.storage
    .get(KEY)
    .then(function (saved) {
      if (!saved) return;
      if (
        typeof saved.from !== 'number' ||
        !isFinite(saved.from) ||
        saved.from < 0 ||
        saved.from > 1
      ) {
        return clearPersisted();
      }
      if (typeof saved.at === 'number' && Date.now() - saved.at > MAX_RESTORE_AGE_MS) {
        return clearPersisted();
      }
      fadeFrom = saved.from;
      return restore();
    })
    .catch(function () {});
});

api.on('track:play', function () {
  lastPosition = -1;
  restore();
});

api.on('track:end', function () {
  lastPosition = -1;
  restore();
});

// Wyłączenie wtyczki w trakcie wyciszania: host czeka na ten hook przed
// ubiciem workera, więc głośność wraca do wartości sprzed fade'u.
api.on('app:stop', function () {
  return restore();
});

api.on('track:timeupdate', function (payload) {
  if (!payload || typeof payload.position !== 'number') return;
  var position = payload.position;
  // Seek w tył przerywa wyciszanie; głośność wraca, zanim policzymy stan dla
  // nowej pozycji. Bez tego skok w tył zostawiał ściszony utwór.
  var seeked = lastPosition >= 0 && position < lastPosition;
  lastPosition = position;
  var ready = seeked ? restore() : Promise.resolve();
  return ready.then(function () {
    // Token bierzemy po ewentualnym restore: spóźnione `volumeNow` ze starej
    // pozycji nie może ponownie ściszyć utworu.
    return consider(payload, epoch);
  });
});

function consider(payload, token) {
  return seconds().then(function (fade) {
    if (token !== epoch) return;
    if (fade <= 0) return;
    var duration = typeof payload.duration === 'number' ? payload.duration : 0;
    if (duration <= 0) return;
    var left = duration - payload.position;
    if (left > fade) {
      // Przewinięcie poza strefę wyciszania też musi przywrócić głośność.
      if (fadeFrom !== null) restore();
      return;
    }
    if (fadeFrom === null) {
      if (starting) return;
      starting = true;
      return volumeNow().then(function (vol) {
        if (token !== epoch) return;
        var from = vol === null ? 0.5 : vol;
        // Najpierw zapis, potem obniżenie głośności: crash w dowolnym momencie
        // zostawia stan, który app:start potrafi odkręcić.
        return persist(from).then(function () {
          if (token !== epoch) return;
          starting = false;
          if (fadeFrom === null) fadeFrom = from;
          apply(left, fade, fadeFrom);
        });
      });
    }
    apply(left, fade, fadeFrom);
  });
}

function apply(left, fade, from) {
  var factor = Math.max(0, Math.min(1, left / fade));
  api.action('player:setVolume', { volume: from * factor }).catch(function () {});
}

api.log.info('Wyciszanie: końcówka każdego utworu jest ściszana');
