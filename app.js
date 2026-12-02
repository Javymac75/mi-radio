"use strict";


/* =====================================================
   CONFIG
===================================================== */

const CONFIG = {

  catalogUrl:
    "./radio.json",

  storageKey:
    "mi-radio-v2-favorites",

  libraryKey:
    "mi-radio-v3-stations",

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

// La colección Radio es independiente de Favoritos.
// En la primera ejecución migra automáticamente los favoritos existentes.
let library = loadJSON(CONFIG.libraryKey, null);
if (!Array.isArray(library)) {
  library = [...favorites];
  saveJSON(CONFIG.libraryKey, library);
}
// Garantiza que los favoritos siempre pertenezcan a la colección.
favorites = favorites.filter(item => library.some(saved => saved.id === item.id));
saveJSON(CONFIG.storageKey, favorites);

let settings =
  loadJSON(
    CONFIG.settingsKey,
    {
      darkMode: true,
      autoReconnect: true
    }
  );

function applyTheme() {
  const theme = settings.darkMode ? "dark" : "light";

  document.documentElement.setAttribute("data-theme", theme);
  document.documentElement.style.colorScheme = theme;
}

applyTheme();

let currentStation = null;

let currentSourceIndex = 0;

let hls = null;

let reconnectTimer = null;

let sleepTimer = null;

const HISTORY_KEY = "mi-radio-v1-song-history";
let songHistory = loadJSON(HISTORY_KEY, []);
if (!Array.isArray(songHistory)) songHistory = [];
let lastRecordedTrackKey = "";
let lastRecordedTrackAt = 0;
const RADIO_EPG_URL = "https://www.tdtchannels.com/epg/RADIO.json";
let radioEpg = null;
let radioEpgPromise = null;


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


  if (id === "radioScreen") renderLibrary();
  if (id === "favoritesScreen") renderFavorites();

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

          epg_id:
            channel.epg_id || null,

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

function createStationElement(station, mode = "search") {
  const item = document.createElement("article");
  item.className = "radio-item";

  const image = document.createElement("img");
  image.className = "radio-logo";
  image.alt = station.name;
  if (station.logo) image.src = station.logo;
  image.onerror = () => image.removeAttribute("src");

  const info = document.createElement("div");
  info.className = "radio-info";
  const name = document.createElement("div");
  name.className = "radio-name";
  name.textContent = station.name;
  const meta = document.createElement("div");
  meta.className = "radio-meta";
  meta.textContent = [station.area, station.country].filter(Boolean).join(" · ");
  info.append(name, meta);

  const actions = document.createElement("div");
  actions.className = "radio-actions";
  const play = document.createElement("button");
  play.textContent = "▶";
  play.title = "Reproducir";
  play.addEventListener("click", () => playStation(station));
  actions.appendChild(play);

  if (mode === "search") {
    const add = document.createElement("button");
    add.textContent = isInLibrary(station) ? "✓" : "+";
    add.title = isInLibrary(station) ? "Ya está en Radio" : "Añadir a Radio";
    add.disabled = isInLibrary(station);
    add.addEventListener("click", () => { addToLibrary(station); renderSearchResults(); });
    actions.appendChild(add);
  } else {
    const favorite = document.createElement("button");
    favorite.textContent = isFavorite(station) ? "♥" : "♡";
    favorite.title = isFavorite(station) ? "Quitar de Favoritos" : "Añadir a Favoritos";
    favorite.addEventListener("click", () => { toggleFavorite(station); });
    actions.appendChild(favorite);

    const remove = document.createElement("button");
    remove.textContent = "×";
    remove.title = "Eliminar de Radio";
    remove.setAttribute("aria-label", "Eliminar " + station.name + " de Radio");
    remove.addEventListener("click", () => removeFromLibrary(station));
    actions.appendChild(remove);
  }

  item.append(image, info, actions);
  return item;
}


/* =====================================================
   PLAYER
===================================================== */

async function playStation(
  station,
  sourceIndex = null
) {
  const sources = station.options || [];
  if (!sources.length) {
    setStatus("No hay fuentes disponibles");
    return;
  }

  // Si la emisora ofrece varios formatos, primero dejamos elegir al usuario.
  // Si cancela, la emisora que ya estaba sonando no se interrumpe.
  if (sourceIndex === null && sources.length > 1) {
    const selectedIndex = await chooseStationSource(station);
    if (selectedIndex === null) return;
    sourceIndex = selectedIndex;
  }

  currentStation = station;
  lastRecordedTrackKey = "";
  songTitle.textContent = "Radio streaming";
  clearReconnect();
  currentSourceIndex = Number.isInteger(sourceIndex) ? sourceIndex : 0;
  updatePlayer();
  await playSource(sources[currentSourceIndex]);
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

  /*
   * Preferimos hls.js cuando el navegador lo soporta: además de
   * reproducir HLS, permite leer los metadatos ID3 de los segmentos.
   * En Safari/iOS sin MSE usamos el reproductor HLS nativo como respaldo.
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

    // HLS puede transportar metadatos ID3 con el título de la canción.
    if (Hls.Events.FRAG_PARSING_METADATA) {
      hls.on(Hls.Events.FRAG_PARSING_METADATA, (_event, data) => {
        (data.samples || []).forEach(sample => {
          const parsed = parseStreamMetadata(sample.data || sample);
          if (parsed) recordSongMetadata(parsed);
        });
      });
    }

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
   STREAM METADATA / SONG HISTORY
===================================================== */

function splitArtistTitle(raw) {
  const cleaned = String(raw || "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const titleOnly = cleaned.replace(/^StreamTitle\s*=\s*['\"]?/i, "").replace(/['\"]?;?$/g, "").trim();
  if (!titleOnly || /^(unknown|radio streaming|live)$/i.test(titleOnly)) return null;
  const parts = titleOnly.split(/\s+-\s+|\s+–\s+/);
  if (parts.length >= 2) return { artist: parts.shift().trim(), title: parts.join(" - ").trim() };
  return { artist: "", title: titleOnly };
}

function decodeId3Text(frameBytes) {
  if (!frameBytes || frameBytes.length < 2) return "";
  const encoding = frameBytes[0];
  const data = frameBytes.subarray(1);
  try {
    if (encoding === 1) return new TextDecoder("utf-16").decode(data).replace(/\0/g, "").trim();
    if (encoding === 2) return new TextDecoder("utf-16be").decode(data).replace(/\0/g, "").trim();
    if (encoding === 3) return new TextDecoder("utf-8").decode(data).replace(/\0/g, "").trim();
    return new TextDecoder("windows-1252").decode(data).replace(/\0/g, "").trim();
  } catch { return ""; }
}

function readId3Size(bytes, offset, version) {
  if (offset + 4 > bytes.length) return 0;
  if (version >= 4) {
    return ((bytes[offset] & 0x7f) << 21) |
      ((bytes[offset + 1] & 0x7f) << 14) |
      ((bytes[offset + 2] & 0x7f) << 7) |
      (bytes[offset + 3] & 0x7f);
  }
  return bytes[offset] * 0x1000000 + (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) + bytes[offset + 3];
}

function parseId3Frames(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 10) return null;
  let offset = 0;
  let title = "";
  let artist = "";
  let guard = 0;

  // Algunos streams concatenan más de una etiqueta ID3 en el mismo sample.
  while (offset + 10 <= bytes.length && guard++ < 8) {
    if (String.fromCharCode(...bytes.subarray(offset, offset + 3)) !== "ID3") {
      // Permite localizar una cabecera ID3 posterior, pero no interpreta PRIV como texto.
      let next = -1;
      for (let i = offset; i + 10 <= bytes.length; i++) {
        if (bytes[i] === 0x49 && bytes[i + 1] === 0x44 && bytes[i + 2] === 0x33) { next = i; break; }
      }
      if (next < 0) break;
      offset = next;
    }

    const version = bytes[offset + 3] || 3;
    const tagSize = readId3Size(bytes, offset + 6, 4);
    const tagEnd = Math.min(bytes.length, offset + 10 + tagSize);
    let frameOffset = offset + 10;

    while (frameOffset + 10 <= tagEnd) {
      const frameId = String.fromCharCode(...bytes.subarray(frameOffset, frameOffset + 4));
      if (!/^[A-Z0-9]{4}$/.test(frameId) || frameId === "\0\0\0\0") break;
      const frameSize = readId3Size(bytes, frameOffset + 4, version);
      if (!frameSize || frameSize < 1 || frameOffset + 10 + frameSize > tagEnd) break;
      const frameData = bytes.subarray(frameOffset + 10, frameOffset + 10 + frameSize);
      if (frameId === "TIT2") title = decodeId3Text(frameData) || title;
      if (frameId === "TPE1") artist = decodeId3Text(frameData) || artist;
      frameOffset += 10 + frameSize;
    }

    offset = tagEnd > offset + 10 ? tagEnd : offset + 10;
  }

  title = title.replace(/^StreamTitle\s*=\s*/i, "").trim();
  artist = artist.replace(/^StreamArtist\s*=\s*/i, "").trim();
  return title && !/^(unknown|radio streaming|live)$/i.test(title) ? { title, artist } : null;
}

function parseStreamMetadata(payload) {
  if (payload && typeof payload === "object" && !(payload instanceof Uint8Array) && !(payload instanceof ArrayBuffer)) {
    const title = payload.title || payload.TIT2 || payload.text || payload.value;
    const artist = payload.artist || payload.TPE1 || "";
    if (title && !/\b(?:ID3|PRIV|com\.apple\.streamingTransportStreamTimestamp)\b/i.test(String(title))) {
      return { title: String(title).trim(), artist: String(artist).trim() };
    }
  }

  if (typeof payload === "string") {
    const streamTitle = payload.match(/StreamTitle\s*=\s*['\"]([^'\"]{2,180})['\"]/i);
    if (streamTitle) return splitArtistTitle(streamTitle[1]);

    // Safari puede exponer el primer texto ID3 seguido de la carga binaria PRIV.
    // Conservamos únicamente el texto limpio anterior a la etiqueta ID3.
    if (/\bID3\b|\bPRIV\b|com\.apple\.streamingTransportStreamTimestamp/i.test(payload)) {
      const cleanPrefix = payload.split(/\bID3\b|\bPRIV\b|com\.apple\.streamingTransportStreamTimestamp/i)[0]
        .replace(/[\u0000-\u001f]/g, " ").trim();
      return cleanPrefix && cleanPrefix.length <= 180 ? { title: cleanPrefix, artist: "" } : null;
    }
    return splitArtistTitle(payload);
  }

  try {
    const bytes = payload instanceof ArrayBuffer ? new Uint8Array(payload) : payload;
    if (!(bytes instanceof Uint8Array)) return null;
    const id3 = parseId3Frames(bytes);
    if (id3) return id3;
    const text = new TextDecoder("utf-8").decode(bytes);
    if (/\bID3\b|\bPRIV\b|com\.apple\.streamingTransportStreamTimestamp/i.test(text)) return null;
    const match = text.match(/StreamTitle\s*=\s*['\"]([^'\"]{2,180})['\"]/i);
    return match ? splitArtistTitle(match[1]) : null;
  } catch (error) {
    console.debug("No se pudieron leer metadatos de la emisión", error);
  }
  return null;
}

function recordSongMetadata(metadata) {
  if (!currentStation || !metadata || !metadata.title) return;
  const title = String(metadata.title).trim();
  const artist = String(metadata.artist || "").trim();
  if (!title || title.length > 180) return;
  const key = `${currentStation.id || currentStation.name}|${artist}|${title}`.toLowerCase();
  const now = Date.now();
  if (key === lastRecordedTrackKey && now - lastRecordedTrackAt < 30 * 60 * 1000) return;
  lastRecordedTrackKey = key;
  lastRecordedTrackAt = now;
  const entry = {
    title,
    artist,
    station: currentStation.name,
    timestamp: now
  };
  songHistory.unshift(entry);
  songHistory = songHistory.slice(0, 20);
  saveJSON(HISTORY_KEY, songHistory);
  songTitle.textContent = artist ? `${artist} · ${title}` : title;
  renderSongHistory();
}

function handleTextTrack(track) {
  if (!track) return;
  try { track.mode = "hidden"; } catch {}
  track.addEventListener("cuechange", () => {
    const cue = track.activeCues && track.activeCues[0];
    if (!cue) return;
    const parsed = parseStreamMetadata(cue.text || cue.value || "");
    if (parsed) recordSongMetadata(parsed);
  });
}

if (audio.textTracks) {
  Array.from(audio.textTracks).forEach(handleTextTrack);
  audio.textTracks.addEventListener?.("addtrack", event => handleTextTrack(event.track));
  audio.addEventListener("loadedmetadata", () => Array.from(audio.textTracks).forEach(handleTextTrack));
}

function renderSongHistory() {
  const list = document.getElementById("historyList");
  const empty = document.getElementById("historyEmpty");
  if (!list || !empty) return;
  list.innerHTML = "";
  empty.hidden = songHistory.length > 0;
  songHistory.forEach(entry => {
    const row = document.createElement("article");
    row.className = "history-row";
    const info = document.createElement("div");
    info.className = "history-info";
    const name = document.createElement("strong");
    name.textContent = entry.title;
    const detail = document.createElement("span");
    detail.textContent = entry.artist || "";
    detail.hidden = !entry.artist;
    const time = document.createElement("time");
    time.dateTime = new Date(entry.timestamp).toISOString();
    time.textContent = new Date(entry.timestamp).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    info.append(name, detail);
    row.append(info, time);
    list.appendChild(row);
  });
}

/* =====================================================
   PROGRAMMING GUIDE · TDTCHANNELS RADIO EPG JSON
===================================================== */

const scheduleModal = document.getElementById("scheduleModal");
const scheduleStationName = document.getElementById("scheduleStationName");
const scheduleContent = document.getElementById("scheduleContent");
const scheduleExternalLink = document.getElementById("scheduleExternalLink");

function getStationEpgId(station) {
  if (!station) return null;
  if (station.epg_id) return station.epg_id;
  const match = catalog.find(item => item.id === station.id) ||
    catalog.find(item => item.name.toLocaleLowerCase("es") === String(station.name || "").toLocaleLowerCase("es"));
  return match ? match.epg_id : null;
}

function normalizeEpgRoot(data) {
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.channels)) return data.channels;
  if (data && Array.isArray(data.epg)) return data.epg;
  if (data && data.channels && typeof data.channels === "object") {
    return Object.entries(data.channels).map(([id, value]) => ({ id, ...value }));
  }
  if (data && typeof data === "object") {
    // Algunas variantes publican el identificador EPG como clave del objeto raíz.
    const entries = Object.entries(data).filter(([, value]) => value && typeof value === "object");
    if (entries.length) return entries.map(([id, value]) => ({ id, ...value }));
  }
  throw new Error("El JSON EPG no contiene una lista de canales reconocible");
}

async function loadRadioEpg() {
  if (radioEpg) return radioEpg;
  if (radioEpgPromise) return radioEpgPromise;

  radioEpgPromise = (async () => {
    // Primero intentamos una copia local para evitar restricciones CORS.
    try {
      const localResponse = await fetch("./radio-epg.json", { cache: "no-store" });
      if (localResponse.ok) return normalizeEpgRoot(await localResponse.json());
    } catch (_) { /* La copia local es opcional. */ }

    const response = await fetch(RADIO_EPG_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`EPG HTTP ${response.status}`);
    return normalizeEpgRoot(await response.json());
  })();

  try {
    radioEpg = await radioEpgPromise;
    return radioEpg;
  } catch (error) {
    radioEpgPromise = null;
    throw error;
  }
}

function epgTimestamp(value) {
  if (value === null || value === undefined || value === "") return NaN;

  // XMLTV compacto: YYYYMMDDHHmmss[ +/-ZZZZ ]. Debe comprobarse
  // antes de tratar la cadena como un timestamp Unix.
  const compact = String(value).trim().match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\s*([+-])(\d{2})(\d{2}))?$/);
  if (compact) {
    const [, y, mo, d, h, mi, sec, sign, offH, offM] = compact;
    let timestamp = Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec);
    if (sign) {
      const offset = (+offH * 60 + +offM) * 60000 * (sign === "+" ? 1 : -1);
      timestamp -= offset;
    }
    return timestamp;
  }

  if (typeof value === "number" || /^\d+(?:\.\d+)?$/.test(String(value).trim())) {
    let number = Number(value);
    if (!Number.isFinite(number)) return NaN;
    // Admite segundos, milisegundos y microsegundos Unix.
    if (number >= 1e14) number /= 1000;
    else if (number < 1e11) number *= 1000;
    return number;
  }

  const text = String(value).trim();
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function normalizeEpgKey(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es").replace(/[^a-z0-9]/g, "");
}

function findEpgChannel(data, station, epgId) {
  const targetId = normalizeEpgKey(epgId);
  const targetName = normalizeEpgKey(station && station.name);
  const idFields = ["name", "id", "epg_id", "epgId", "epgID", "channel", "tvg_id", "tvgId", "tvg-id"];
  const exactId = data.find(item => idFields.some(key => normalizeEpgKey(item && item[key]) === targetId));
  if (exactId) return exactId;
  return data.find(item => [item && item.name, item && item.id, item && item.channel]
    .some(value => normalizeEpgKey(value) === targetName));
}

function pickEpgField(object, names, pattern) {
  if (!object || typeof object !== "object") return undefined;
  const entries = Object.entries(object);
  for (const name of names) {
    const found = entries.find(([key, value]) => key.toLowerCase() === name && value !== null && value !== undefined && value !== "");
    if (found) return found[1];
  }
  const found = entries.find(([key, value]) => pattern.test(key.toLowerCase()) && value !== null && value !== undefined && value !== "");
  return found ? found[1] : undefined;
}

function getEventBounds(event) {
  if (!event || typeof event !== "object") return { start: NaN, end: NaN };
  const startValue = pickEpgField(event,
    ["start", "start_time", "starttime", "start_timestamp", "starttimestamp", "start_ts", "start_at", "startat", "startdatetime", "start_date_time", "startdate", "begin", "begin_time", "from", "inicio", "fecha_inicio", "time", "timestamp", "datetime", "date"],
    /(start|begin|inicio|from|^time$|timestamp|datetime|^date$)/);
  const endValue = pickEpgField(event,
    ["end", "stop", "end_time", "endtime", "end_timestamp", "endtimestamp", "end_ts", "end_at", "endat", "enddatetime", "end_date_time", "enddate", "to", "until", "finish", "fin", "fecha_fin"],
    /(end|stop|finish|until|fecha_fin|(^|_)to$|^fin$)/);

  const start = epgTimestamp(startValue);
  let end = epgTimestamp(endValue);
  if (!Number.isFinite(end) && Number.isFinite(start)) {
    const durationValue = event.duration ?? event.duration_seconds ?? event.durationSeconds ?? event.length;
    if (typeof durationValue === "string" && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(durationValue.trim())) {
      const parts = durationValue.trim().split(":").map(Number);
      const seconds = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
      end = start + seconds * 1000;
    } else if (Number.isFinite(Number(durationValue)) && durationValue !== null && durationValue !== "") {
      const duration = Number(durationValue);
      end = start + (duration < 100000 ? duration * 1000 : duration);
    }
  }
  return { start, end };
}

function formatEpgTime(value) {
  return new Date(value).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
}

function renderScheduleEvents(channel) {
  const now = Date.now();
  const eventCandidate = channel.events ?? channel.programmes ?? channel.programs ?? channel.items ?? channel.schedule ?? channel.event;
  let rawEvents = Array.isArray(eventCandidate) ? eventCandidate : [];
  if (!rawEvents.length && eventCandidate && typeof eventCandidate === "object") {
    rawEvents = Object.entries(eventCandidate).map(([key, value]) => {
      if (value && typeof value === "object") return { start: key, ...value };
      return { start: key, title: String(value || "") };
    });
  }

  const parsed = rawEvents.map(event => {
    const bounds = getEventBounds(event);
    return {
      title: String(event.title || event.name || event.programme || event.program || event.description || event.label || event.event || "Programa sin título"),
      start: bounds.start,
      end: bounds.end
    };
  }).filter(event => Number.isFinite(event.start)).sort((a, b) => a.start - b.start);

  // Algunas exportaciones omiten el final y solo publican el inicio.
  // En ese caso usamos el inicio del siguiente programa como límite.
  parsed.forEach((event, index) => {
    if (!Number.isFinite(event.end) || event.end <= event.start) {
      const next = parsed[index + 1];
      event.end = next && next.start > event.start ? next.start : event.start + 60 * 60 * 1000;
    }
  });

  const events = parsed.filter(event => event.end > now).slice(0, 12);
  if (!events.length) {
    scheduleContent.textContent = rawEvents.length
      ? "La guía contiene programas, pero no hay horarios futuros válidos para esta emisora."
      : "La guía no contiene emisiones para esta emisora.";
    return;
  }

  scheduleContent.innerHTML = "";
  events.forEach(event => {
    const row = document.createElement("article");
    row.className = "epg-event" + (event.start <= now && event.end > now ? " is-current" : "");
    const time = document.createElement("time");
    time.textContent = `${formatEpgTime(event.start)} – ${formatEpgTime(event.end)}`;
    const title = document.createElement("strong");
    title.textContent = event.title;
    const state = document.createElement("span");
    state.className = "epg-event-state";
    state.textContent = event.start <= now && event.end > now ? "AHORA" : "PRÓXIMAMENTE";
    row.append(time, title, state);
    scheduleContent.appendChild(row);
  });
}

document.getElementById("scheduleButton").addEventListener("click", async () => {
  scheduleStationName.textContent = currentStation ? currentStation.name : "Selecciona una emisora";
  scheduleContent.textContent = "Cargando programación de TDTChannels…";
  scheduleExternalLink.href = RADIO_EPG_URL;
  scheduleModal.classList.add("show");
  scheduleModal.setAttribute("aria-hidden", "false");

  const epgId = getStationEpgId(currentStation);
  if (!currentStation) {
    scheduleContent.textContent = "Primero selecciona una emisora en Radio.";
    return;
  }
  if (!epgId) {
    scheduleContent.textContent = "Esta emisora no tiene identificador EPG en el catálogo de TDTChannels.";
    return;
  }

  try {
    const data = await loadRadioEpg();
    const channel = findEpgChannel(data, currentStation, epgId);
    if (!channel) {
      scheduleContent.textContent = `No hemos encontrado el identificador ${epgId} en la guía EPG de TDTChannels.`;
      return;
    }
    renderScheduleEvents(channel);
  } catch (error) {
    console.warn("No se pudo cargar la guía EPG", error);
    scheduleContent.textContent = "No se pudo descargar el JSON EPG desde el navegador (posible restricción CORS). Puedes abrir el archivo de la guía y, si hace falta, guardar una copia local llamada radio-epg.json junto a index.html.";
  }
});

document.getElementById("closeSchedule").addEventListener("click", () => {
  scheduleModal.classList.remove("show");
  scheduleModal.setAttribute("aria-hidden", "true");
});

document.getElementById("historyButton").addEventListener("click", () => {
  renderSongHistory();
  document.getElementById("historyModal").classList.add("show");
  document.getElementById("historyModal").setAttribute("aria-hidden", "false");
});

document.getElementById("closeHistory").addEventListener("click", () => {
  document.getElementById("historyModal").classList.remove("show");
  document.getElementById("historyModal").setAttribute("aria-hidden", "true");
});

document.getElementById("clearHistory").addEventListener("click", () => {
  songHistory = [];
  saveJSON(HISTORY_KEY, songHistory);
  renderSongHistory();
});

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
    setNowPlayingAnimation(true);

  }
);


audio.addEventListener(
  "pause",
  () => {

    playButton.textContent =
      "▶";
    setNowPlayingAnimation(false);

  }
);


audio.addEventListener(
  "waiting",
  () => {

    setStatus(
      "Buffering..."
    );
    setNowPlayingAnimation(false);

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
      setNowPlayingAnimation(false);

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
   SOURCE CHOOSER
===================================================== */

const sourceModal = document.getElementById("sourceModal");
const sourceChoices = document.getElementById("sourceChoices");
let sourceChoiceResolve = null;

function chooseStationSource(station) {
  return new Promise(resolve => {
    sourceChoiceResolve = resolve;
    sourceChoices.innerHTML = "";
    (station.options || []).forEach((source, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "source-choice";
      const format = String(source.format || detectFormat(source.url) || "audio").toUpperCase();
      const label = source.label || format || `Fuente ${index + 1}`;
      button.innerHTML = `<strong></strong><span></span>`;
      button.querySelector("strong").textContent = label;
      button.querySelector("span").textContent = format;
      button.addEventListener("click", () => closeSourceChooser(index));
      sourceChoices.appendChild(button);
    });
    sourceModal.classList.add("show");
    sourceModal.setAttribute("aria-hidden", "false");
  });
}

function closeSourceChooser(index = null) {
  sourceModal.classList.remove("show");
  sourceModal.setAttribute("aria-hidden", "true");
  if (sourceChoiceResolve) {
    sourceChoiceResolve(index);
    sourceChoiceResolve = null;
  }
}

document.getElementById("closeSourceChooser").addEventListener("click", () => closeSourceChooser(null));
sourceModal.addEventListener("click", event => {
  if (event.target === sourceModal) closeSourceChooser(null);
});

/* =====================================================
   PLAYER UI
===================================================== */

function setNowPlayingAnimation(active) {
  const card = document.getElementById("nowPlayingCard");
  if (card) card.classList.toggle("is-playing", Boolean(active));
}

function updatePlayer() {

  const nowPlayingCard = document.getElementById("nowPlayingCard");
  const nowPlayingName = document.getElementById("nowPlayingName");
  const nowPlayingLogo = document.getElementById("nowPlayingLogo");
  const nowPlayingPlaceholder = document.getElementById("nowPlayingPlaceholder");

  // La tarjeta permanece visible en Radio incluso antes de elegir emisora.
  // Así la zona central no desaparece por depender de un evento de reproducción.
  if (nowPlayingCard) nowPlayingCard.hidden = false;
  setNowPlayingAnimation(!audio.paused && !audio.ended);

  if (!currentStation) {
    if (nowPlayingName) nowPlayingName.textContent = "Selecciona una emisora";
    const nowPlayingStatus = document.getElementById("nowPlayingStatus");
    if (nowPlayingStatus) nowPlayingStatus.textContent = "Elige una emisora de tu lista para empezar";
    if (nowPlayingLogo) {
      nowPlayingLogo.removeAttribute("src");
      nowPlayingLogo.style.display = "none";
    }
    if (nowPlayingPlaceholder) nowPlayingPlaceholder.style.display = "block";
    return;
  }

  if (nowPlayingName) nowPlayingName.textContent = currentStation.name;
  if (nowPlayingLogo && nowPlayingPlaceholder) {
    if (currentStation.logo) {
      nowPlayingLogo.src = currentStation.logo;
      nowPlayingLogo.style.display = "block";
      nowPlayingPlaceholder.style.display = "none";
    } else {
      nowPlayingLogo.removeAttribute("src");
      nowPlayingLogo.style.display = "none";
      nowPlayingPlaceholder.style.display = "block";
    }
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



}


function setStatus(
  text
) {

  playerStatus.textContent =
    text;

  const nowPlayingStatus = document.getElementById("nowPlayingStatus");
  if (nowPlayingStatus) nowPlayingStatus.textContent = text;

}


/* =====================================================
   FAVORITES
===================================================== */

function isInLibrary(station) {
  return library.some(item => item.id === station.id);
}

function isFavorite(station) {
  return favorites.some(item => item.id === station.id);
}

function persistCollections() {
  saveJSON(CONFIG.libraryKey, library);
  saveJSON(CONFIG.storageKey, favorites);
}

function addToLibrary(station) {
  if (!isInLibrary(station)) library.push(station);
  persistCollections();
  renderLibrary();
}

function removeFromLibrary(station) {
  library = library.filter(item => item.id !== station.id);
  favorites = favorites.filter(item => item.id !== station.id);
  persistCollections();
  renderLibrary();
  renderFavorites();
}

function toggleFavorite(station) {
  if (!isInLibrary(station)) library.push(station);
  if (isFavorite(station)) {
    favorites = favorites.filter(item => item.id !== station.id);
  } else {
    favorites.push(station);
  }
  persistCollections();
  renderLibrary();
  renderFavorites();
}

function renderLibrary() {
  const container = document.getElementById("radioLibraryList");
  const empty = document.getElementById("emptyRadioLibrary");
  container.innerHTML = "";
  empty.style.display = library.length ? "none" : "block";
  library.forEach(station => container.appendChild(createStationElement(station, "library")));
}

function renderFavorites() {
  const container = document.getElementById("favoritesList");
  const empty = document.getElementById("emptyFavorites");
  container.innerHTML = "";
  empty.style.display = favorites.length ? "none" : "block";
  favorites.forEach(station => container.appendChild(createStationElement(station, "library")));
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


      addToLibrary(station);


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


darkMode.addEventListener("change", () => {
  settings.darkMode = darkMode.checked;
  applyTheme();
  saveJSON(CONFIG.settingsKey, settings);
});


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
      library = [];
      persistCollections();
      renderLibrary();
      renderFavorites();

    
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


renderLibrary();
renderFavorites();

loadCatalog();
