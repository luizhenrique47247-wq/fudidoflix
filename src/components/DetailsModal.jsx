import React, { useState, useEffect, useRef } from 'react';
import { X, Play, Info, Clapperboard, Plus, Check, Eye, Loader2, Star } from 'lucide-react';
import { fetchTMDB, IMG_BASE_URL, IMG_POSTER_URL } from '../services/api';
import * as Storage from '../services/storageService';
import AgeRatingBadge from './AgeRatingBadge';
import NetflixDropdown from './NetflixDropdown';
import { showToast } from './ToastContainer';

export default function DetailsModal({
  id,
  type: rawType,
  onClose,
  onPlay,
  onPlayTrailer,
  onSelectActor,
  onSelectGenre,
  onSelectMedia
}) {
  const type = rawType === 'anime' ? 'tv' : rawType;
  const [details, setDetails] = useState(null);
  const [credits, setCredits] = useState(null);
  const [titleLogo, setTitleLogo] = useState(null);
  const [ageRating, setAgeRating] = useState('L');
  const [isInList, setIsInList] = useState(false);
  const [savedProgress, setSavedProgress] = useState(null);
  const [loading, setLoading] = useState(true);
  const [seasonsData, setSeasonsData] = useState([]);
  const [selectedSeason, setSelectedSeason] = useState('');
  const [episodes, setEpisodes] = useState([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [similarItems, setSimilarItems] = useState([]);

  const modalScrollRef = useRef(null);
  const episodesReqRef = useRef(0);

  useEffect(() => {
    const origBody = document.body.style.overflow;
    const origHtml = document.documentElement.style.overflow;

    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);

    return () => {
      document.body.style.overflow = origBody;
      document.documentElement.style.overflow = origHtml;
      window.removeEventListener('keydown', handleEsc);
    };
  }, [onClose]);

  useEffect(() => {
    if (!id || !type) return;
    let cancelled = false;

    // Scroll back to top smoothly when switching to a similar item inside modal
    modalScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });

    const handleStorageSync = () => {
      if (!cancelled) {
        setIsInList(Storage.isItemInMyList(id, type));
        setSavedProgress(Storage.getPlaybackProgress(id, type));
      }
    };
    window.addEventListener('fudidoFlixStorageUpdated', handleStorageSync);

    const loadData = async () => {
      setLoading(true);
      setTitleLogo(null);
      setSimilarItems([]);
      setSeasonsData([]);
      setEpisodes([]);
      setSavedProgress(Storage.getPlaybackProgress(id, type));

      const certEndpoint =
        type === 'movie' ? `/movie/${id}/release_dates` : `/tv/${id}/content_ratings`;

      try {
        const [detailsData, creditsData, imagesData, similarData, certData] = await Promise.all([
          fetchTMDB(`/${type}/${id}`),
          fetchTMDB(`/${type}/${id}/credits`),
          fetchTMDB(`/${type}/${id}/images?include_image_language=pt,en,null`),
          fetchTMDB(`/${type}/${id}/similar`),
          fetchTMDB(certEndpoint)
        ]);
        if (cancelled) return;

        setDetails(detailsData);
        setCredits(creditsData);
        setIsInList(Storage.isItemInMyList(id, type));

        if (similarData?.results?.length > 0) {
          setSimilarItems(
            similarData.results.filter((item) => item.backdrop_path || item.poster_path).slice(0, 8)
          );
        } else {
          fetchTMDB(`/${type}/${id}/recommendations`).then((recData) => {
            if (cancelled) return;
            setSimilarItems(
              (recData?.results || [])
                .filter((item) => item.backdrop_path || item.poster_path)
                .slice(0, 8)
            );
          });
        }

        if (imagesData?.logos?.length > 0) {
          const ptLogo = imagesData.logos.find((l) => l.iso_639_1 === 'pt');
          const enLogo = imagesData.logos.find((l) => l.iso_639_1 === 'en');
          const chosenLogo = ptLogo || enLogo || imagesData.logos[0];
          if (chosenLogo) {
            setTitleLogo(`${IMG_BASE_URL}${chosenLogo.file_path}`);
          }
        }

        let rating = 'L';
        if (certData?.results) {
          const brRating = certData.results.find((res) => res.iso_3166_1 === 'BR');
          if (brRating) {
            if (type === 'movie' && brRating.release_dates?.length > 0) {
              rating = brRating.release_dates.find((rd) => rd.certification)?.certification || 'L';
            } else if (type === 'tv') {
              rating = brRating.rating || 'L';
            }
          }
        }
        setAgeRating(rating === '' ? 'L' : rating);

        if (type === 'tv' && detailsData?.seasons) {
          const validSeasons = detailsData.seasons.filter(
            (s) => s.season_number > 0 && s.episode_count > 0
          );
          setSeasonsData(validSeasons);
          if (validSeasons.length > 0) {
            const latestSaved = Storage.getPlaybackProgress(id, type);
            const savedSeasonMatch = validSeasons.find(
              (s) => s.season_number === Number(latestSaved?.season)
            );
            const initialSeasonNum = savedSeasonMatch
              ? savedSeasonMatch.season_number
              : validSeasons[0].season_number;
            setSelectedSeason(initialSeasonNum.toString());
            fetchEpisodes(id, initialSeasonNum);
          }
        }
      } catch (error) {
        if (!cancelled) {
          console.error('Erro ao carregar detalhes do modal:', error);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadData();
    return () => {
      cancelled = true;
      episodesReqRef.current += 1;
      window.removeEventListener('fudidoFlixStorageUpdated', handleStorageSync);
    };
  }, [id, type]);

  const fetchEpisodes = async (seriesId, seasonNum) => {
    const reqId = ++episodesReqRef.current;
    setLoadingEpisodes(true);
    try {
      const data = await fetchTMDB(`/tv/${seriesId}/season/${seasonNum}`);
      if (reqId !== episodesReqRef.current) return;
      setEpisodes(data?.episodes || []);
    } catch (e) {
      if (reqId !== episodesReqRef.current) return;
      console.error('Erro ao buscar episódios:', e);
      setEpisodes([]);
    } finally {
      if (reqId === episodesReqRef.current) {
        setLoadingEpisodes(false);
      }
    }
  };

  const handleSeasonSelect = async (seasonStr) => {
    setSelectedSeason(seasonStr);
    await fetchEpisodes(id, parseInt(seasonStr, 10));
  };

  const handleToggleMyList = () => {
    if (!details) return;
    const itemData = {
      id: details.id,
      type,
      title: details.title || details.name,
      poster_path: details.poster_path,
      backdrop_path: details.backdrop_path || '',
      vote_average: details.vote_average ?? null,
      release_date: details.release_date || details.first_air_date || '',
      media_type: type
    };

    if (isInList) {
      Storage.removeFromMyList(details.id, type);
      setIsInList(false);
      showToast('Removido da Minha Lista', 'info');
    } else {
      Storage.saveToMyList(itemData);
      setIsInList(true);
      showToast('Adicionado à Minha Lista!', 'success');
    }
  };

  const buildPlayPayload = () => ({
    title: details.title || details.name,
    name: details.name || '',
    original_title: details.original_title || '',
    original_name: details.original_name || '',
    poster_path: details.poster_path,
    backdrop_path: details.backdrop_path || '',
    vote_average: details.vote_average ?? null,
    release_date: details.release_date || details.first_air_date || '',
    imdb_id: details.imdb_id || details.external_ids?.imdb_id || null,
    fullSeasonsData: seasonsData
  });

  const handlePlayClick = () => {
    if (!details) return;
    const hasResume = savedProgress && Number(savedProgress.progressPct || 0) < 90;
    const seasonNum =
      type === 'tv'
        ? Number(hasResume && savedProgress.season ? savedProgress.season : selectedSeason) || 1
        : null;
    const episodeNum =
      type === 'tv'
        ? Number(hasResume && savedProgress.episode ? savedProgress.episode : episodes[0]?.episode_number || 1)
        : null;

    onPlay(details.id, type, seasonNum, episodeNum, buildPlayPayload());
    onClose();
  };

  const handleEpisodePlayClick = (episode) => {
    onPlay(details.id, type, parseInt(selectedSeason, 10) || 1, episode.episode_number, buildPlayPayload());
    onClose();
  };

  if (!id || !type) return null;

  const seasonOptions = seasonsData.map((season) => ({
    value: season.season_number.toString(),
    label: `Temporada ${season.season_number} (${season.episode_count} episódios)`
  }));

  const hasResume = Boolean(
    savedProgress &&
      ((savedProgress.currentTime >= 60 && Number(savedProgress.progressPct || 0) < 90) ||
        (type === 'tv' && savedProgress.season && savedProgress.episode))
  );
  const resumeRemainingMins =
    hasResume && savedProgress.duration > 0 && savedProgress.currentTime >= 0
      ? Math.max(1, Math.ceil((savedProgress.duration - savedProgress.currentTime) / 60))
      : null;
  const playLabel = hasResume
    ? type === 'tv' && savedProgress.season && savedProgress.episode
      ? `Continuar T${savedProgress.season}·E${String(savedProgress.episode).padStart(2, '0')}`
      : resumeRemainingMins
      ? `Continuar • ${resumeRemainingMins}m`
      : 'Continuar'
    : 'Assistir';

  const primaryYear = (details?.release_date || details?.first_air_date || '').substring(0, 4);
  const relevancePct =
    details?.vote_average && Number(details.vote_average) > 0
      ? Math.round(Number(details.vote_average) * 10)
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={details ? details.title || details.name : 'Detalhes do título'}
      className="fixed inset-0 z-[100] details-modal-backdrop flex justify-center items-start overflow-y-auto pt-4 sm:pt-8 md:pt-10 px-2 sm:px-4 pb-8 animate-fade-in"
    >
      <div className="fixed inset-0" onClick={onClose} />

      <div
        ref={modalScrollRef}
        className="relative w-full max-w-[900px] max-h-[calc(100vh-2rem)] md:max-h-[calc(100vh-4rem)] overflow-y-auto bg-[#181818] border border-white/10 text-white rounded-xl shadow-[0_25px_80px_rgba(0,0,0,0.95)] z-10 scrollbar-none animate-scale-up"
      >
        {/* Zero-height sticky close button so hero image sits cleanly at y=0 */}
        <div className="sticky top-0 h-0 z-50 flex justify-end pointer-events-none">
          <button
            type="button"
            onClick={onClose}
            className="mt-4 mr-4 w-9 h-9 rounded-full bg-[#181818]/90 hover:bg-zinc-800 text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer shadow-xl pointer-events-auto"
            aria-label="Fechar detalhes"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-44">
            <Loader2 className="w-10 h-10 text-[#E50914] animate-spin mb-4" />
            <p className="text-zinc-400 text-sm font-medium">Carregando detalhes...</p>
          </div>
        ) : (
          details && (
            <>
              {/* Hero Fanart Banner */}
              <div className="relative w-full h-[270px] sm:h-[370px] md:h-[440px] flex items-end pb-8 overflow-hidden bg-zinc-950">
                {(details.backdrop_path || details.poster_path) && (
                  <img
                    src={`${IMG_BASE_URL}${details.backdrop_path || details.poster_path}`}
                    alt={details.title || details.name}
                    className="absolute inset-0 w-full h-full object-cover object-top"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#181818] via-[#181818]/35 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/25 to-transparent" />

                <div className="relative z-10 px-6 sm:px-10 md:px-12 w-full">
                  {titleLogo ? (
                    <img
                      src={titleLogo}
                      alt={details.title || details.name}
                      className="max-h-20 sm:max-h-28 md:max-h-32 max-w-[240px] sm:max-w-[380px] object-contain drop-shadow-[0_8px_18px_rgba(0,0,0,0.95)] select-none mb-5 animate-fade-in"
                    />
                  ) : (
                    <h3 className="text-2xl sm:text-4xl md:text-5xl font-black text-white leading-tight drop-shadow-lg tracking-tight select-none mb-5 max-w-2xl">
                      {details.title || details.name}
                    </h3>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handlePlayClick}
                      className="flex items-center gap-2 px-6 sm:px-7 py-2.5 bg-white hover:bg-white/80 active:scale-[0.98] text-black font-bold rounded-[4px] transition-all text-sm sm:text-base cursor-pointer shadow-lg"
                    >
                      <Play className="w-5 h-5 fill-black stroke-black" />
                      <span>{playLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onPlayTrailer(details.id, type);
                        onClose();
                      }}
                      className="flex items-center gap-2 px-5 py-2.5 bg-zinc-700/70 hover:bg-zinc-600/80 text-white font-semibold rounded-[4px] backdrop-blur-md transition-colors text-sm sm:text-base cursor-pointer border border-white/15"
                    >
                      <Clapperboard className="w-4 h-4" />
                      <span>Trailer</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleMyList}
                      className={`flex items-center justify-center w-10 h-10 rounded-full border-2 transition-all cursor-pointer ${
                        isInList
                          ? 'border-white bg-white/15 text-white'
                          : 'border-white/55 bg-black/40 hover:border-white text-white'
                      }`}
                      title={isInList ? 'Remover de Minha Lista' : 'Adicionar a Minha Lista'}
                      aria-label={isInList ? 'Remover de Minha Lista' : 'Adicionar a Minha Lista'}
                    >
                      {isInList ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Metadata & Credits Columns */}
              <div className="px-6 sm:px-10 md:px-12 py-6 grid grid-cols-1 md:grid-cols-3 gap-8">
                <div className="md:col-span-2 space-y-4">
                  <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold">
                    {relevancePct !== null && (
                      <span className="text-[#46d369] font-bold">{relevancePct}% relevante</span>
                    )}

                    {primaryYear && (
                      <span className="text-zinc-300 font-medium">{primaryYear}</span>
                    )}

                    {(type === 'movie' ? Boolean(details.runtime) : Boolean(details.number_of_seasons)) && (
                      <span className="text-zinc-300 font-medium">
                        {type === 'movie'
                          ? `${Math.floor(details.runtime / 60)}h ${details.runtime % 60}min`
                          : `${details.number_of_seasons} ${
                              details.number_of_seasons === 1 ? 'temporada' : 'temporadas'
                            }`}
                      </span>
                    )}

                    <AgeRatingBadge rating={ageRating} />

                    {details.vote_average > 0 && (
                      <div className="inline-flex items-center gap-1 text-amber-400 font-bold text-xs bg-amber-500/10 border border-amber-500/25 px-2 py-0.5 rounded-[3px] select-none">
                        <Star className="w-3 h-3 fill-amber-400 stroke-amber-400" />
                        <span>{details.vote_average.toFixed(1)}</span>
                      </div>
                    )}

                    <span className="border border-white/40 text-zinc-300 text-[10px] px-1.5 py-0.5 rounded-[2px] font-bold leading-none select-none">
                      HD
                    </span>
                  </div>

                  <p className="text-zinc-200 text-sm sm:text-[15px] leading-relaxed font-normal">
                    {details.overview || 'Sem descrição disponível.'}
                  </p>
                </div>

                {/* Right Column: Visual Cast + Clickable Genres */}
                <div className="space-y-5 text-xs sm:text-[13px]">
                  {credits?.cast?.length > 0 && (
                    <div>
                      <span className="text-zinc-400 font-medium block mb-2.5">Elenco principal:</span>
                      <div className="flex flex-wrap gap-2">
                        {credits.cast.slice(0, 6).map((actor) => {
                          const initials = actor.name
                            .split(' ')
                            .map((n) => n[0])
                            .slice(0, 2)
                            .join('');
                          return (
                            <button
                              key={actor.id}
                              type="button"
                              onClick={() => {
                                onSelectActor(actor.id, actor.name);
                                onClose();
                              }}
                              className="inline-flex items-center gap-1.5 bg-[#242428] hover:bg-[#323238] border border-white/10 rounded-full pr-2.5 pl-1 py-1 transition-colors cursor-pointer group"
                            >
                              {actor.profile_path ? (
                                <img
                                  src={`${IMG_POSTER_URL}${actor.profile_path}`}
                                  alt={actor.name}
                                  className="w-6 h-6 rounded-full object-cover shrink-0"
                                />
                              ) : (
                                <span className="w-6 h-6 rounded-full bg-zinc-700 text-[10px] font-bold text-white flex items-center justify-center shrink-0">
                                  {initials}
                                </span>
                              )}
                              <span className="text-zinc-200 group-hover:text-white truncate max-w-[120px]">
                                {actor.name}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {details.genres?.length > 0 && (
                    <div>
                      <span className="text-zinc-400 font-medium block mb-2">Gêneros:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {details.genres.map((genre) => (
                          <button
                            key={genre.id}
                            type="button"
                            onClick={() => {
                              onSelectGenre(genre.id, genre.name, type);
                              onClose();
                            }}
                            className="px-2.5 py-1 rounded-[4px] bg-white/5 hover:bg-white/15 border border-white/10 text-zinc-200 hover:text-white transition-colors cursor-pointer"
                          >
                            {genre.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Episodes Section */}
              {type === 'tv' && seasonsData.length > 0 && (
                <div className="px-6 sm:px-10 md:px-12 py-8 border-t border-white/10">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
                    <h4 className="text-xl sm:text-2xl font-bold text-white">Episódios</h4>
                    <NetflixDropdown
                      value={selectedSeason}
                      options={seasonOptions}
                      onChange={handleSeasonSelect}
                      align="right"
                    />
                  </div>

                  {loadingEpisodes ? (
                    <div className="flex items-center justify-center py-12">
                      <Loader2 className="w-8 h-8 text-[#E50914] animate-spin" />
                    </div>
                  ) : (
                    <div className="divide-y divide-white/10">
                      {episodes.map((ep) => {
                        const isWatched = Storage.isEpisodeWatched(
                          id,
                          'tv',
                          parseInt(selectedSeason, 10),
                          ep.episode_number
                        );
                        const fallbackImg = 'https://placehold.co/320x180/181818/555?text=EP';
                        const epImg = ep.still_path ? `${IMG_POSTER_URL}${ep.still_path}` : fallbackImg;

                        return (
                          <div
                            key={ep.id}
                            onClick={() => handleEpisodePlayClick(ep)}
                            className="flex items-center gap-4 p-3.5 sm:p-4 rounded-md hover:bg-[#262626] transition-colors cursor-pointer group"
                          >
                            <span className="text-zinc-400 font-semibold text-base sm:text-xl w-7 text-center shrink-0">
                              {ep.episode_number}
                            </span>

                            <div className="relative shrink-0 w-28 sm:w-36 aspect-video rounded-[4px] overflow-hidden bg-zinc-900 border border-white/10">
                              <img
                                src={epImg}
                                alt={ep.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                onError={(e) => {
                                  e.target.src = fallbackImg;
                                }}
                              />
                              <div className="absolute inset-0 bg-black/45 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                <div className="w-9 h-9 rounded-full border-2 border-white bg-black/50 flex items-center justify-center">
                                  <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                </div>
                              </div>
                              {isWatched && (
                                <>
                                  <div className="absolute top-1.5 right-1.5 bg-black/80 rounded-full p-1 border border-white/15">
                                    <Eye className="w-3 h-3 text-[#E50914]" />
                                  </div>
                                  <div className="absolute inset-x-0 bottom-0 h-[3px] bg-[#E50914]" />
                                </>
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <h5 className="text-white font-semibold text-sm sm:text-[15px] truncate group-hover:text-white">
                                  {ep.name}
                                </h5>
                                {ep.runtime ? (
                                  <span className="text-xs text-zinc-400 font-medium shrink-0">
                                    {ep.runtime} min
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-zinc-400 text-xs sm:text-[13px] line-clamp-2 mt-1 leading-relaxed">
                                {ep.overview || 'Sem sinopse para este episódio.'}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Similar Titles Grid (Official 2:3 Vertical Posters) */}
              {similarItems.length > 0 && (
                <div className="px-6 sm:px-10 md:px-12 py-8 border-t border-white/10">
                  <h4 className="text-xl sm:text-2xl font-bold text-white mb-5">
                    Títulos semelhantes
                  </h4>

                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5 sm:gap-4">
                    {similarItems.map((item) => {
                      const itemYear = (item.release_date || item.first_air_date || '').substring(
                        0,
                        4
                      );
                      const itemRelevance =
                        item.vote_average && Number(item.vote_average) > 0
                          ? Math.round(Number(item.vote_average) * 10)
                          : null;
                      const posterPath = item.poster_path || item.backdrop_path;

                      return (
                        <div
                          key={item.id}
                          onClick={() => {
                            if (onSelectMedia) {
                              onSelectMedia(item.id, type);
                            }
                          }}
                          className="bg-[#232328] rounded-md overflow-hidden shadow-lg hover:bg-[#2c2c33] transition-all cursor-pointer group flex flex-col border border-white/5 hover:border-white/15"
                        >
                          <div className="relative w-full aspect-[2/3] bg-zinc-900 overflow-hidden">
                            {posterPath && (
                              <img
                                src={`${IMG_POSTER_URL}${posterPath}`}
                                alt={item.title || item.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                loading="lazy"
                              />
                            )}
                            <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#232328] via-black/40 to-transparent" />
                            {itemYear && (
                              <span className="absolute top-2 right-2 text-[11px] font-semibold text-white bg-black/75 px-1.5 py-0.5 rounded-[2px] border border-white/10">
                                {itemYear}
                              </span>
                            )}

                            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/40">
                              <div className="w-11 h-11 rounded-full border-2 border-white bg-black/65 text-white flex items-center justify-center shadow-xl">
                                <Info className="w-5 h-5" />
                              </div>
                            </div>
                          </div>

                          <div className="p-3 space-y-1.5 flex-1 flex flex-col">
                            <div className="flex items-center justify-between text-xs font-semibold">
                              {itemRelevance !== null ? (
                                <span className="text-[#46d369]">{itemRelevance}% relevante</span>
                              ) : (
                                <span className="text-zinc-400">Recomendado</span>
                              )}
                              <span className="border border-white/35 text-zinc-300 px-1 py-0.5 rounded-[2px] text-[9px] leading-none font-bold">
                                HD
                              </span>
                            </div>

                            <h5 className="font-bold text-white text-xs sm:text-sm leading-snug line-clamp-1">
                              {item.title || item.name}
                            </h5>

                            <p className="text-zinc-300/75 text-[11px] line-clamp-2 leading-relaxed">
                              {item.overview || 'Sem sinopse disponível.'}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )
        )}
      </div>
    </div>
  );
}
