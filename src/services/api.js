// API TMDB
const API_KEY = import.meta.env.VITE_TMDB_API_KEY || '04c35731a5ee918f014970082a0088b1';
const API_BASE_URL = 'https://api.themoviedb.org/3';
const IMG_BASE_URL = 'https://image.tmdb.org/t/p/original';
const IMG_POSTER_URL = 'https://image.tmdb.org/t/p/w500';

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 250;
const tmdbCache = new Map();
const pendingRequests = new Map();

/**
 * Busca dados da API do TMDB com cache em memória (TTL 5 min) e deduplicação de requisições simultâneas.
 * @param {string} endpoint - O endpoint da API (ex: '/movie/popular')
 * @param {{ signal?: AbortSignal, bypassCache?: boolean }} [options]
 * @returns {Promise<object|null>} Os dados da API ou null em caso de erro.
 */
async function fetchTMDB(endpoint, options = {}) {
    const { signal, bypassCache = false } = options;
    const separator = endpoint.includes('?') ? '&' : '?';
    let url = `${API_BASE_URL}${endpoint}${separator}api_key=${API_KEY}`;
    if (!endpoint.toLowerCase().includes('language=')) {
        url += '&language=pt-BR';
    }

    if (!bypassCache) {
        const cached = tmdbCache.get(url);
        if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
            return cached.data;
        }
        if (cached) tmdbCache.delete(url);
    }

    if (!bypassCache && !signal && pendingRequests.has(url)) {
        return pendingRequests.get(url);
    }

    const requestPromise = (async () => {
        try {
            const response = await fetch(url, signal ? { signal } : undefined);
            if (!response.ok) {
                throw new Error(`Erro de HTTP! Status: ${response.status}`);
            }
            const data = await response.json();
            if (data) {
                if (tmdbCache.size >= MAX_CACHE_ENTRIES) {
                    const oldestKey = tmdbCache.keys().next().value;
                    if (oldestKey) tmdbCache.delete(oldestKey);
                }
                tmdbCache.set(url, { data, ts: Date.now() });
            }
            return data;
        } catch (error) {
            if (error?.name !== 'AbortError') {
                console.error(`Falha ao buscar dados do endpoint: ${endpoint}`, error);
            }
            return null;
        } finally {
            pendingRequests.delete(url);
        }
    })();

    if (!bypassCache && !signal) {
        pendingRequests.set(url, requestPromise);
    }

    return requestPromise;
}

export { API_KEY, API_BASE_URL, IMG_BASE_URL, IMG_POSTER_URL, fetchTMDB };
