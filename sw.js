const CACHE =
  "mi-radio-v11";


const FILES = [

  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
  "./radio.json"

];


self.addEventListener(
  "install",
  event => {

    event.waitUntil(

      caches
        .open(CACHE)
        .then(
          cache =>
            cache.addAll(FILES)
        )

    );

    self.skipWaiting();

  }
);


self.addEventListener(
  "activate",
  event => {

    event.waitUntil(

      caches
        .keys()
        .then(
          keys =>
            Promise.all(

              keys
                .filter(
                  key =>
                    key !== CACHE
                )
                .map(
                  key =>
                    caches.delete(key)
                )

            )
        )

    );

    self.clients.claim();

  }
);


self.addEventListener(
  "fetch",
  event => {

    const url =
      event.request.url;


    /*
     * Nunca cacheamos streams.
     */

    if (
      url.includes(
        "tdtchannels.com/lists/radio.json"
      ) ||
      url.includes("tdtchannels.com/epg/RADIO.json") ||
      url.endsWith("/radio-epg.json") ||
      url.includes(".m3u8") ||
      url.includes(".mp3") ||
      url.includes(".aac") ||
      url.includes(".ogg")
    ) {

      return;

    }


    event.respondWith(

      caches
        .match(event.request)
        .then(
          cached =>
            cached ||
            fetch(event.request)
        )

    );

  }
);
