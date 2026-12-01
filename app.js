"use strict";


/* =====================================================
   CONFIG
===================================================== */

const CONFIG = {

  catalogUrl:
    "https://www.tdtchannels.com/lists/radio.json",

  storageKey:
    "mi-radio-v2-favorites",

  settingsKey:
    "mi-radio-v2-settings"

};


/* =====================================================
   STATE
===================================================== */

let catalog = [];

let favorites =
  loadJSON(
    CONFIG.storageKey,
    []
  );

let settings =
  loadJSON(
    CONFIG.settingsKey,
    {
      darkMode: true,
      autoReconnect: true
    }
  );

let currentStation = null;

let currentSourceIndex = 0;

let hls = null;

let reconnectTimer = null;

let sleepTimer = null;


/* =====================================================
   ELEMENTS
===================================================== */

const audio =
  document.getElementById("audio");

const stationName =
  document.getElementById("stationName");

const stationLogo =
  document.getElementById("stationLogo");

const stationPlaceholder =
  document.getElementById(
    "stationPlaceholder"
  );

const playerStatus =
  document.getElementById(
    "playerStatus"
  );

const songTitle =
  document.getElementById(
    "songTitle"
  );

const playButton =
  document.getElementById(
    "playButton"
  );

const volume =
  document.getElementById(
    "volume"
  );

const favoriteButton =
  document.getElementById(
    "favoriteButton"
  );

const sourceSelector =
  document.getElementById(
    "sourceSelector"
  );

const sourceSelect =
  document.getElementById(
    "sourceSelect"
  );


/* =====================================================
   STORAGE
===================================================== */

function loadJSON(key, fallback) {

  try {

    const value =
      localStorage.getItem(key);

    return value
      ? JSON.parse(value)
      : fallback;

  } catch {

    return fallback;

  }

}


function saveJSON(key, value) {

  localStorage.setItem(
    key,
    JSON.stringify(value)
  );

}


/* =====================================================
   NAVIGATION
===================================================== */

document
  .querySelectorAll(".nav")
  .forEach(button => {

    button.addEventListener(
      "click",
      () => {

        showScreen(
          button.dataset.screen
        );

      }
    );

  });


function showScreen(id) {

  document
    .querySelectorAll(".screen")
    .forEach(screen => {

      screen.classList.toggle(
        "active",
        screen.id === id
      );

    });


  document
    .querySelectorAll(".nav")
    .forEach(button => {

      button.classList.toggle(
        "active",
        button.dataset.screen === id
      );

    });


  if (
    id === "favoritesScreen"
  ) {

    renderFavorites();

  }

}


/* =====================================================
   CATALOG
===================================================== */

async function loadCatalog() {

  const status =
    document.getElementById(
      "catalogStatus"
    );

  status.textContent =
    "Actualizando catálogo...";


  try {

    const response =
      await fetch(
        CONFIG.catalogUrl,
        {
          cache: "no-store"
        }
      );


    if (!response.ok) {

      throw new Error(
        `HTTP ${response.status}`
      );

    }


    const data =
      await response.json();


    catalog =
      parseCatalog(data);


    populateFilters();

    renderSearchResults();


    status.textContent =
      `${catalog.length} emisoras disponibles`;


  } catch (error) {

    console.error(error);

    status.textContent =
      "No se pudo cargar TDTChannels.";

  }

}


function parseCatalog(data) {

  const result = [];


  /*
   * TDTChannels organiza actualmente
   * las emisoras por país / ámbito.
   */

  for (
    const country of
    data.countries || []
  ) {

    for (
      const ambit of
      country.ambits || []
    ) {

      for (
        const channel of
        ambit.channels || []
      ) {

        const station = {

          id:
            createId(
              channel.name,
              channel.options
            ),

          name:
            channel.name || "Radio",

          logo:
            channel.logo || "",

          web:
            channel.web || "",

          country:
            country.name || "",

          area:
            ambit.name || "",

          options:
            normalizeOptions(
              channel.options || []
            )

        };


        if (
          station.options.length
        ) {

          result.push(station);

        }

      }

    }

  }


  return result;

}


/* =====================================================
   STREAM OPTIONS
===================================================== */

function normalizeOptions(options) {

  return options
    .map((option, index) => {

      if (
        typeof option === "string"
      ) {

        return {

          url: option,

          format:
            detectFormat(option),

          label:
            `Fuente ${index + 1}`

        };

      }


      return {

        url:
          option.url ||
          option.href ||
          "",

        format:
          (
            option.format ||
            detectFormat(
              option.url || ""
            )
          ).toLowerCase(),

        label:
          option.name ||
          option.label ||
          option.format ||
          `Fuente ${index + 1}`

      };

    })
    .filter(
      option =>
        isValidUrl(option.url)
    );

}


function detectFormat(url) {

  const clean =
    url
      .toLowerCase()
      .split("?")[0];


  if (
    clean.endsWith(".m3u8") ||
    clean.includes("m3u8")
  ) {

    return "m3u8";

  }


  if (
    clean.endsWith(".ogg") ||
    clean.endsWith(".oga")
  ) {

    return "ogg";

  }


  if (
    clean.endsWith(".aac")
  ) {

    return "aac";

  }


  if (
    clean.endsWith(".mp3")
  ) {

    return "mp3";

  }


  return "stream";

}


/* =====================================================
   SEARCH
===================================================== */

const searchInput =
  document.getElementById(
    "searchInput"
  );

const countryFilter =
  document.getElementById(
    "countryFilter"
  );

const areaFilter =
  document.getElementById(
    "areaFilter"
  );


searchInput.addEventListener(
  "input",
  renderSearchResults
);


countryFilter.addEventListener(
  "change",
  renderSearchResults
);


areaFilter.addEventListener(
  "change",
  renderSearchResults
);


function renderSearchResults() {

  const container =
    document.getElementById(
      "radioResults"
    );


  const query =
    searchInput.value
      .trim()
      .toLowerCase();


  const country =
    countryFilter.value;


  const area =
    areaFilter.value;


  const results =
    catalog
      .filter(station => {

        const matchesQuery =
          !query ||
          station.name
            .toLowerCase()
            .includes(query);


        const matchesCountry =
          !country ||
          station.country === country;


        const matchesArea =
          !area ||
          station.area === area;


        return (
          matchesQuery &&
          matchesCountry &&
          matchesArea
        );

      })
      .slice(0, 150);


  container.innerHTML = "";


  for (const station of results) {

    container.appendChild(
      createStationElement(
        station
      )
    );

  }


  if (!results.length) {

    container.innerHTML = `
      <div class="empty">
        No se encontraron emisoras.
      </div>
    `;

  }

}


/* =====================================================
   FILTERS
===================================================== */

function populateFilters() {

  const countries =
    unique(
      catalog.map(
        station =>
          station.country
      )
    );


  const areas =
    unique(
      catalog.map(
        station =>
          station.area
      )
    );


  countryFilter.innerHTML =
    `<option value="">
      Todos los países
    </option>`;


  for (const country of countries) {

    const option =
      document.createElement(
        "option"
      );

    option.value = country;
    option.textContent = country;

    countryFilter.appendChild(
      option
    );

  }


  areaFilter.innerHTML =
    `<option value="">
      Todos los ámbitos
    </option>`;


  for (const area of areas) {

    const option =
      document.createElement(
        "option"
      );

    option.value = area;
    option.textContent = area;

    areaFilter.appendChild(
      option
    );

  }

}


/* =====================================================
   STATION UI
===================================================== */

function createStationElement(
  station
) {

  const item =
    document.createElement("article");

  item.className =
    "radio-item";


  const image =
    document.createElement("img");

  image.className =
    "radio-logo";

  image.alt =
    station.name;

  image.src =
    station.logo;


  image.onerror = () => {

    image.removeAttribute(
      "src"
    );

  };


  const info =
    document.createElement("div");

  info.className =
    "radio-info";


  const name =
    document.createElement("div");

  name.className =
    "radio-name";

  name.textContent =
    station.name;


  const meta =
    document.createElement("div");

  meta.className =
    "radio-meta";

  meta.textContent =
    [
      station.area,
      station.country
    ]
      .filter(Boolean)
      .join(" · ");


  info.appendChild(name);
  info.appendChild(meta);


  const actions =
    document.createElement(
      "div"
    );

  actions.className =
    "radio-actions";


  const play =
    document.createElement("button");

  play.textContent = "▶";

  play.title =
    "Reproducir";


  play.addEventListener(
    "click",
    () => {

      playStation(station);

    }
  );


  const favorite =
    document.createElement("button");

  favorite.textContent =
    isFavorite(station)
      ? "♥"
      : "♡";


  favorite.addEventListener(
    "click",
    () => {

      toggleFavorite(station);

      favorite.textContent =
        isFavorite(station)
          ? "♥"
          : "♡";

    }
  );


  actions.appendChild(play);
  actions.appendChild(favorite);


  item.appendChild(image);
  item.appendChild(info);
  item.appendChild(actions);


  return item;

}


/* =====================================================
   PLAYER
===================================================== */

async function playStation(
  station,
  sourceIndex = 0
) {

  currentStation =
    station;


  clearReconnect();


  currentSourceIndex =
    sourceIndex;


  updatePlayer();


  const sources =
    station.options || [];


  if (!sources.length) {

    setStatus(
      "No hay fuentes disponibles"
    );

    return;

  }


  await playSource(
    sources[currentSourceIndex]
  );

}


async function playSource(
  source
) {

  if (!source) {

    setStatus(
      "Fuente no disponible"
    );

    return;

  }


  destroyHls();


  audio.pause();

  audio.removeAttribute(
    "src"
  );


  setStatus(
    `Conectando · ${source.label}`
  );


  const format =
    (
      source.format ||
      detectFormat(source.url)
    ).toLowerCase();


  try {

    if (
      format === "m3u8" ||
      source.url
        .toLowerCase()
        .includes(".m3u8")
    ) {

      await playHls(
        source.url
      );

    } else {

      await playNative(
        source.url
      );

    }

  } catch (error) {

    console.error(
      "Playback error:",
      error
    );

    setStatus(
      "No se pudo reproducir esta fuente"
    );

    scheduleReconnect();

  }

}


/* =====================================================
   NATIVE AUDIO
===================================================== */

async function playNative(
  url
) {

  audio.src = url;

  audio.load();

  await audio.play();

}


/* =====================================================
   HLS
===================================================== */

async function playHls(
  url
) {

  /*
   * Safari / iOS tiene soporte HLS
   * integrado en el elemento media.
   */

  if (
    audio.canPlayType(
      "application/vnd.apple.mpegurl"
    )
  ) {

    audio.src = url;

    audio.load();

    await audio.play();

    return;

  }


  /*
   * Chrome / Android / otros
   * navegadores compatibles con MSE.
   */

  if (
    window.Hls &&
    Hls.isSupported()
  ) {

    hls =
      new Hls({

        enableWorker: true,

        lowLatencyMode: true,

        backBufferLength: 30

      });


    hls.loadSource(url);

    hls.attachMedia(audio);


    await new Promise(
      (resolve, reject) => {

        const onReady = () => {

          cleanup();

          resolve();

        };


        const onError =
          (event, data) => {

            if (
              data &&
              data.fatal
            ) {

              cleanup();

              reject(
                new Error(
                  data.details ||
                  "HLS error"
                )
              );

            }

          };


        const cleanup = () => {

          hls.off(
            Hls.Events.MANIFEST_PARSED,
            onReady
          );

          hls.off(
            Hls.Events.ERROR,
            onError
          );

        };


        hls.on(
          Hls.Events.MANIFEST_PARSED,
          onReady
        );

        hls.on(
          Hls.Events.ERROR,
          onError
        );

      }
    );


    await audio.play();

    return;

  }


  throw new Error(
    "HLS no soportado"
  );

}


/* =====================================================
   HLS CLEANUP
===================================================== */

function destroyHls() {

  if (hls) {

    try {
      hls.destroy();
    } catch {}

    hls = null;

  }

}


/* =====================================================
   PLAYER EVENTS
===================================================== */

audio.addEventListener(
  "playing",
  () => {

    playButton.textContent =
      "⏸";

    setStatus(
      "● Reproduciendo"
    );

  }
);


audio.addEventListener(
  "pause",
  () => {

    playButton.textContent =
      "▶";

  }
);


audio.addEventListener(
  "waiting",
  () => {

    setStatus(
      "Buffering..."
    );

  }
);


audio.addEventListener(
  "error",
  () => {

    if (
      !audio.paused
    ) {

      setStatus(
        "Error de conexión"
      );

      scheduleReconnect();

    }

  }
);


/* =====================================================
   PLAY BUTTON
===================================================== */

playButton.addEventListener(
  "click",
  async () => {

    if (!currentStation) {

      showScreen(
        "searchScreen"
      );

      return;

    }


    if (
      audio.paused
    ) {

      try {

        await audio.play();

      } catch {

        playStation(
          currentStation,
          currentSourceIndex
        );

      }

    } else {

      audio.pause();

    }

  }
);


/* =====================================================
   RECONNECTION
===================================================== */

function scheduleReconnect() {

  if (
    !settings.autoReconnect ||
    !currentStation
  ) {

    return;

  }


  clearReconnect();


  reconnectTimer =
    setTimeout(
      () => {

        setStatus(
          "Reconectando..."
        );


        const nextIndex =
          (
            currentSourceIndex + 1
          ) %
          currentStation.options.length;


        currentSourceIndex =
          nextIndex;


        playSource(
          currentStation.options[
            nextIndex
          ]
        );

      },
      4000
    );

}


function clearReconnect() {

  if (
    reconnectTimer
  ) {

    clearTimeout(
      reconnectTimer
    );

    reconnectTimer = null;

  }

}


/* =====================================================
   SOURCE SELECTOR
===================================================== */

function updateSourceSelector() {

  const sources =
    currentStation?.options || [];


  sourceSelect.innerHTML = "";


  if (
    sources.length <= 1
  ) {

    sourceSelector.classList.add(
      "hidden"
    );

    return;

  }


  sourceSelector.classList.remove(
    "hidden"
  );


  sources.forEach(
    (source, index) => {

      const option =
        document.createElement(
          "option"
        );

      option.value =
        index;

      option.textContent =
        source.label ||
        `Fuente ${index + 1}`;


      sourceSelect.appendChild(
        option
      );

    }
  );


  sourceSelect.value =
    currentSourceIndex;

}


sourceSelect.addEventListener(
  "change",
  () => {

    currentSourceIndex =
      Number(
        sourceSelect.value
      );


    playSource(
      currentStation.options[
        currentSourceIndex
      ]
    );

  }
);


/* =====================================================
   PLAYER UI
===================================================== */

function updatePlayer() {

  if (!currentStation) {
    return;
  }


  stationName.textContent =
    currentStation.name;


  songTitle.textContent =
    "Radio streaming";


  if (
    currentStation.logo
  ) {

    stationLogo.src =
      currentStation.logo;

    stationLogo.style.display =
      "block";

    stationPlaceholder.style.display =
      "none";

  } else {

    stationLogo.removeAttribute(
      "src"
    );

    stationLogo.style.display =
      "none";

    stationPlaceholder.style.display =
      "block";

  }


  updateFavoriteButton();

  updateSourceSelector();

}


function setStatus(
  text
) {

  playerStatus.textContent =
    text;

}


/* =====================================================
   FAVORITES
===================================================== */

function isFavorite(
  station
) {

  return favorites.some(
    item =>
      item.id === station.id
  );

}


function toggleFavorite(
  station
) {

  if (
    isFavorite(station)
  ) {

    favorites =
      favorites.filter(
        item =>
          item.id !== station.id
      );

  } else {

    favorites.push(
      station
    );

  }


  saveJSON(
    CONFIG.storageKey,
    favorites
  );


  updateFavoriteButton();

  renderFavorites();

}


function updateFavoriteButton() {

  if (
    !currentStation
  ) {

    favoriteButton.textContent =
      "♡ Favorito";

    return;

  }


  favoriteButton.textContent =
    isFavorite(currentStation)
      ? "♥ Quitar favorito"
      : "♡ Favorito";

}


favoriteButton.addEventListener(
  "click",
  () => {

    if (
      currentStation
    ) {

      toggleFavorite(
        currentStation
      );

    }

  }
);


/* =====================================================
   FAVORITES UI
===================================================== */

function renderFavorites() {

  const container =
    document.getElementById(
      "favoritesList"
    );

  const empty =
    document.getElementById(
      "emptyFavorites"
    );


  container.innerHTML = "";


  if (
    favorites.length === 0
  ) {

    empty.style.display =
      "block";

    return;

  }


  empty.style.display =
    "none";


  favorites.forEach(
    station => {

      const item =
        createStationElement(
          station
        );


      const remove =
        document.createElement(
          "button"
        );

      remove.textContent =
        "🗑";


      remove.addEventListener(
        "click",
        () => {

          favorites =
            favorites.filter(
              item =>
                item.id !== station.id
            );


          saveJSON(
            CONFIG.storageKey,
            favorites
          );


          renderFavorites();

          updateFavoriteButton();

        }
      );


      item
        .querySelector(
          ".radio-actions"
        )
        .appendChild(
          remove
        );


      container.appendChild(
        item
      );

    }
  );

}


/* =====================================================
   MANUAL STATION
===================================================== */

const stationModal =
  document.getElementById(
    "stationModal"
  );


document
  .getElementById(
    "addStationButton"
  )
  .addEventListener(
    "click",
    () => {

      stationModal.classList.add(
        "show"
      );

    }
  );


document
  .getElementById(
    "closeModal"
  )
  .addEventListener(
    "click",
    () => {

      stationModal.classList.remove(
        "show"
      );

    }
  );


document
  .getElementById(
    "stationForm"
  )
  .addEventListener(
    "submit",
    event => {

      event.preventDefault();


      const name =
        document.getElementById(
          "stationNameInput"
        ).value.trim();


      const url =
        document.getElementById(
          "stationUrlInput"
        ).value.trim();


      const logo =
        document.getElementById(
          "stationLogoInput"
        ).value.trim();


      const format =
        document.getElementById(
          "stationFormatInput"
        ).value;


      const station = {

        id:
          "manual-" +
          crypto.randomUUID(),

        name,

        logo,

        country: "",

        area:
          "Emisora personalizada",

        web: "",

        options: [

          {

            url,

            format:
              format === "auto"
                ? detectFormat(url)
                : format,

            label:
              "Stream principal"

          }

        ]

      };


      favorites.push(
        station
      );


      saveJSON(
        CONFIG.storageKey,
        favorites
      );


      stationModal.classList.remove(
        "show"
      );


      event.target.reset();


      renderFavorites();

      playStation(
        station
      );

    }
  );


/* =====================================================
   SLEEP TIMER
===================================================== */

const timerModal =
  document.getElementById(
    "timerModal"
  );


document
  .getElementById(
    "timerButton"
  )
  .addEventListener(
    "click",
    () => {

      timerModal.classList.add(
        "show"
      );

    }
  );


document
  .getElementById(
    "closeTimer"
  )
  .addEventListener(
    "click",
    () => {

      timerModal.classList.remove(
        "show"
      );

    }
  );


document
  .querySelectorAll(
    ".timer-options button"
  )
  .forEach(button => {

    button.addEventListener(
      "click",
      () => {

        const minutes =
          Number(
            button.dataset.minutes
          );


        setSleepTimer(
          minutes
        );


        timerModal.classList.remove(
          "show"
        );

      }
    );

  });


function setSleepTimer(
  minutes
) {

  if (
    sleepTimer
  ) {

    clearTimeout(
      sleepTimer
    );

    sleepTimer = null;

  }


  if (
    minutes <= 0
  ) {

    setStatus(
      "Temporizador cancelado"
    );

    return;

  }


  setStatus(
    `Se apagará en ${minutes} min`
  );


  sleepTimer =
    setTimeout(
      () => {

        audio.pause();

        setStatus(
          "Temporizador finalizado"
        );

      },
      minutes * 60 * 1000
    );

}


/* =====================================================
   VOLUME
===================================================== */

const savedVolume =
  localStorage.getItem(
    "mi-radio-volume"
  );


if (
  savedVolume !== null
) {

  volume.value =
    savedVolume;

  audio.volume =
    Number(savedVolume);

}


volume.addEventListener(
  "input",
  () => {

    audio.volume =
      Number(volume.value);


    localStorage.setItem(
      "mi-radio-volume",
      volume.value
    );

  }
);


/* =====================================================
   SETTINGS
===================================================== */

const darkMode =
  document.getElementById(
    "darkMode"
  );


const autoReconnect =
  document.getElementById(
    "autoReconnect"
  );


darkMode.checked =
  settings.darkMode;


autoReconnect.checked =
  settings.autoReconnect;


darkMode.addEventListener(
  "change",
  () => {

    settings.darkMode =
      darkMode.checked;

    saveJSON(
      CONFIG.settingsKey,
      settings
    );

  }
);


autoReconnect.addEventListener(
  "change",
  () => {

    settings.autoReconnect =
      autoReconnect.checked;

    saveJSON(
      CONFIG.settingsKey,
      settings
    );

  }
);


document
  .getElementById(
    "settingsButton"
  )
  .addEventListener(
    "click",
    () => {

      showScreen(
        "settingsScreen"
      );

    }
  );


document
  .getElementById(
    "clearFavorites"
  )
  .addEventListener(
    "click",
    () => {

      if (
        !confirm(
          "¿Borrar todas las emisoras guardadas?"
        )
      ) {

        return;

      }


      favorites = [];


      saveJSON(
        CONFIG.storageKey,
        favorites
      );


      renderFavorites();

      updateFavoriteButton();

    }
  );


/* =====================================================
   REFRESH
===================================================== */

document
  .getElementById(
    "refreshButton"
  )
  .addEventListener(
    "click",
    loadCatalog
  );


/* =====================================================
   HELPERS
===================================================== */

function isValidUrl(
  value
) {

  try {

    const url =
      new URL(value);

    return (
      url.protocol === "http:" ||
      url.protocol === "https:"
    );

  } catch {

    return false;

  }

}


function unique(
  values
) {

  return [
    ...new Set(
      values.filter(Boolean)
    )
  ].sort();

}


function createId(
  name,
  options
) {

  const source =
    name +
    JSON.stringify(options || []);


  let hash = 0;


  for (
    let i = 0;
    i < source.length;
    i++
  ) {

    hash =
      (
        (hash << 5) -
        hash +
        source.charCodeAt(i)
      ) |
      0;

  }


  return (
    "tdt-" +
    Math.abs(hash)
      .toString(36)
  );

}


/* =====================================================
   SERVICE WORKER
===================================================== */

if (
  "serviceWorker" in navigator
) {

  window.addEventListener(
    "load",
    () => {

      navigator.serviceWorker
        .register(
          "./sw.js"
        )
        .catch(
          console.error
        );

    }
  );

}


/* =====================================================
   INITIALIZE
===================================================== */

audio.volume =
  Number(volume.value);


renderFavorites();

loadCatalog();
