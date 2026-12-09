import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Bell,
  UserCircle,
  Menu,
  X,
  Trash2,
  History,
  LogOut,
  Dices,
  Users,
  ChevronDown,
  Sparkles,
  CalendarDays
} from 'lucide-react';
import * as Storage from '../services/storageService';

export default function Navbar({
  activeTab,
  setActiveTab,
  onSearch,
  onClearSearch,
  onClearList,
  onClearHistory,
  onLogout,
  activeProfile,
  onChangeProfile,
  openDetails
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [inbox, setInbox] = useState([]);

  const searchInputRef = useRef(null);
  const searchBoxRef = useRef(null);
  const profileRef = useRef(null);
  const notificationsRef = useRef(null);
  const searchDebounceRef = useRef(null);

  const refreshInbox = () => {
    setInbox(Storage.getInbox());
  };

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });

    const handleStorageUpdate = (e) => {
      if (!e.detail?.key || e.detail.key === 'Inbox') {
        setInbox(Storage.getInbox());
      }
    };
    window.addEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
    window.addEventListener('storage', handleStorageUpdate);

    const handleClickOutside = (event) => {
      if (profileRef.current && !profileRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(event.target)) {
        setNotificationsOpen(false);
      }
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target)) {
        setSearchOpen((prev) => {
          if (prev && !searchInputRef.current?.value) return false;
          return prev;
        });
      }
    };
    window.addEventListener('click', handleClickOutside);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('fudidoFlixStorageUpdated', handleStorageUpdate);
      window.removeEventListener('storage', handleStorageUpdate);
      window.removeEventListener('click', handleClickOutside);
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  useEffect(() => {
    refreshInbox();
  }, [activeProfile?.id]);

  // Trigger live search with 300ms debounce
  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (!val.trim()) {
      if (onClearSearch) onClearSearch();
      return;
    }

    searchDebounceRef.current = setTimeout(() => {
      onSearch(val.trim());
    }, 300);
  };

  const handleClearAndCloseSearch = () => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    setSearchQuery('');
    setSearchOpen(false);
    if (onClearSearch) onClearSearch();
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      if (searchQuery.trim()) {
        onSearch(searchQuery.trim());
      }
    } else if (e.key === 'Escape') {
      handleClearAndCloseSearch();
    }
  };

  const handleNotificationItemClick = (e, item) => {
    e.preventDefault();
    if (item.uniqueId) {
      Storage.removeFromInbox(item.uniqueId);
      refreshInbox();
    }
    const mediaId = item.id || item.seriesId;
    const rawType = item.mediaType || item.itemType || item.type || item.media_type;
    const mediaType =
      rawType === 'movie' || rawType === 'tv' ? rawType : item.seriesId ? 'tv' : 'movie';
    if (openDetails && mediaId) {
      openDetails(mediaId, mediaType);
    }
    setNotificationsOpen(false);
  };

  const handleClearNotification = (e, uniqueId) => {
    e.stopPropagation();
    Storage.removeFromInbox(uniqueId);
    refreshInbox();
  };

  const handleClearAllNotifications = () => {
    Storage.clearInbox();
    refreshInbox();
  };

  const handleTabSelect = (tabId) => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    if (searchQuery) {
      setSearchQuery('');
      setSearchOpen(false);
    }
    setActiveTab(tabId);
  };

  const navItems = [
    { id: 'inicio', name: 'Início' },
    { id: 'tv', name: 'Séries' },
    { id: 'movie', name: 'Filmes' },
    { id: 'anime', name: 'Animes' },
    { id: 'minha-lista', name: 'Minha lista' },
    {
      id: 'estreias',
      name: 'Estreias',
      icon: <CalendarDays className="w-3.5 h-3.5 mr-1 inline-block opacity-85" />
    },
    { id: 'sorte', name: 'Sorte', icon: <Dices className="w-3.5 h-3.5 mr-1 inline-block opacity-85" /> }
  ];

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-50 px-4 md:px-14 h-16 md:h-[68px] flex justify-between items-center transition-colors duration-300 ${
          scrolled
            ? 'bg-[#141414] shadow-[0_6px_24px_rgba(0,0,0,0.6)]'
            : 'bg-gradient-to-b from-black/75 via-black/30 to-transparent'
        }`}
      >
        {/* Left Side: Official Netflix Wordmark + Inline Navigation Links */}
        <div className="flex items-center gap-7 md:gap-9">
          <button
            type="button"
            onClick={() => handleTabSelect('inicio')}
            className="font-brand text-2xl sm:text-3xl md:text-[34px] text-[#E50914] cursor-pointer tracking-wider hover:brightness-110 transition-all select-none leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded"
          >
            FUDIDOFLIX
          </button>

          <nav className="hidden lg:flex items-center gap-5">
            {navItems.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleTabSelect(item.id)}
                  className={`text-sm transition-colors duration-200 cursor-pointer flex items-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 rounded px-1 ${
                    isActive
                      ? 'text-white font-bold'
                      : 'text-[#e5e5e5]/80 hover:text-[#b3b3b3] font-normal'
                  }`}
                >
                  {item.icon}
                  <span>{item.name}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right Side: Live Search, Notifications, Profile & Mobile Trigger */}
        <div className="flex items-center gap-3 sm:gap-5">
          {/* Official Netflix Expandable Live Search */}
          <div ref={searchBoxRef} className="relative flex items-center">
            {searchOpen ? (
              <div className="flex items-center bg-black/85 border border-white/85 px-2.5 py-1.5 w-48 sm:w-64 transition-all duration-200 animate-fade-in">
                <Search className="w-4 h-4 text-white shrink-0 mr-2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  placeholder="Títulos, gente e gêneros"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  onKeyDown={handleSearchKeyDown}
                  className="bg-transparent text-white text-xs sm:text-sm w-full focus:outline-none placeholder-zinc-400"
                />
                <button
                  type="button"
                  onClick={handleClearAndCloseSearch}
                  className="text-zinc-400 hover:text-white transition-colors ml-1 cursor-pointer"
                  aria-label="Limpar busca"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSearchOpen(true);
                  setTimeout(() => searchInputRef.current?.focus(), 60);
                }}
                className="p-1.5 text-white hover:text-zinc-300 transition-colors focus:outline-none cursor-pointer"
                aria-label="Buscar"
              >
                <Search className="w-5 h-5 stroke-[2.2]" />
              </button>
            )}
          </div>

          {/* Notifications Bell */}
          <div className="relative" ref={notificationsRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setNotificationsOpen(!notificationsOpen);
                setProfileOpen(false);
                refreshInbox();
              }}
              className="p-1.5 text-white hover:text-zinc-300 transition-colors relative focus:outline-none cursor-pointer"
              aria-label="Notificações"
            >
              <Bell className="w-5 h-5 stroke-[2.2]" />
              {inbox.length > 0 && (
                <span className="absolute top-0.5 right-0.5 min-w-[16px] h-4 px-1 bg-[#E50914] text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none shadow-md select-none">
                  {inbox.length}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute top-11 right-0 w-[calc(100vw-2rem)] sm:w-96 max-w-sm bg-[#181818] border border-white/15 rounded-md shadow-[0_20px_50px_rgba(0,0,0,0.95)] overflow-hidden z-50 animate-scale-up">
                <div className="flex justify-between items-center px-4 py-3 border-b border-white/10 bg-[#121215]">
                  <div className="flex items-center gap-2">
                    <h4 className="font-bold text-white text-sm">Notificações</h4>
                    {inbox.length > 0 && (
                      <span className="bg-[#E50914] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
                        {inbox.length}
                      </span>
                    )}
                  </div>
                  {inbox.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllNotifications}
                      className="text-xs text-zinc-400 hover:text-white font-medium transition-colors cursor-pointer"
                    >
                      Marcar todas como lidas
                    </button>
                  )}
                </div>

                <ul className="max-h-80 overflow-y-auto divide-y divide-white/10 no-scrollbar">
                  {inbox.length === 0 ? (
                    <li className="p-8 text-center text-sm text-zinc-400 flex flex-col items-center justify-center gap-2">
                      <Bell className="w-7 h-7 text-zinc-600" />
                      <span>Nenhuma notificação no momento</span>
                    </li>
                  ) : (
                    inbox.map((item) => (
                      <li
                        key={item.uniqueId}
                        onClick={(e) => handleNotificationItemClick(e, item)}
                        className="flex items-center p-3.5 hover:bg-white/5 transition-colors cursor-pointer group relative"
                      >
                        {item.image && (
                          <div className="relative w-11 aspect-[2/3] rounded-[3px] overflow-hidden bg-zinc-900 border border-white/10 shrink-0 mr-3.5">
                            <img
                              src={item.image}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              loading="lazy"
                            />
                          </div>
                        )}

                        <div className="flex-1 min-w-0 pr-2">
                          <div className="flex items-center gap-1.5 mb-1">
                            <span
                              className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded-[2px] text-white ${
                                item.badgeColor || 'bg-[#E50914]'
                              }`}
                            >
                              {item.tag || 'Novo'}
                            </span>
                            <span className="text-[11px] text-zinc-400">
                              {item.timeAgo || 'Hoje'}
                            </span>
                          </div>
                          <h5 className="text-xs font-semibold text-zinc-100 leading-tight truncate group-hover:text-white">
                            {item.title}
                          </h5>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                            {item.subtitle}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => handleClearNotification(e, item.uniqueId)}
                          className="p-1 text-zinc-500 hover:text-white opacity-75 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                          title="Remover"
                          aria-label="Remover notificação"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* Profile Menu (Desktop) - Square Netflix Avatar + Rotating Caret */}
          <div className="relative hidden lg:block" ref={profileRef}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setProfileOpen(!profileOpen);
                setNotificationsOpen(false);
              }}
              className="flex items-center gap-1.5 text-white hover:text-zinc-300 transition-colors focus:outline-none cursor-pointer"
              aria-label="Perfil"
            >
              {activeProfile ? (
                <div className="w-8 h-8 rounded-[4px] overflow-hidden border border-white/15 bg-zinc-800 select-none">
                  <img
                    src={activeProfile.avatar}
                    alt={activeProfile.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <UserCircle className="w-7 h-7" />
              )}
              <ChevronDown
                className={`w-4 h-4 text-white transition-transform duration-200 ${
                  profileOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {profileOpen && (
              <div className="absolute top-12 right-0 w-56 bg-black/95 border border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.95)] backdrop-blur-xl z-50 animate-scale-up">
                {/* Active Profile Header */}
                {activeProfile && (
                  <div className="flex items-center gap-3 px-4 py-3 border-b border-white/10">
                    <div className="w-8 h-8 rounded-[4px] overflow-hidden border border-white/20 shrink-0 bg-zinc-800">
                      <img
                        src={activeProfile.avatar}
                        alt={activeProfile.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{activeProfile.name}</p>
                      <p className="text-[10px] text-zinc-400">Perfil ativo</p>
                    </div>
                  </div>
                )}

                <div className="py-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onChangeProfile();
                    }}
                    className="w-full text-left px-4 py-2.5 text-[13px] text-zinc-200 hover:underline hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-zinc-400" />
                    <span>Trocar perfil</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      handleTabSelect('historico');
                    }}
                    className="w-full text-left px-4 py-2.5 text-[13px] text-zinc-200 hover:underline hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <History className="w-4 h-4 text-zinc-400" />
                    <span>Meu histórico</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      window.location.href = './discord/';
                    }}
                    className="w-full text-left px-4 py-2.5 text-[13px] text-rose-300 hover:text-rose-200 hover:bg-rose-500/10 flex items-center justify-between transition-colors font-semibold cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Sparkles className="w-4 h-4 text-rose-400" />
                      <span>Cine Amor</span>
                    </span>
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                  </button>
                </div>

                <div className="border-t border-white/10 py-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onClearList();
                    }}
                    className="w-full text-left px-4 py-2 text-[13px] text-zinc-400 hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4 text-zinc-500" />
                    <span>Limpar minha lista</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onClearHistory();
                    }}
                    className="w-full text-left px-4 py-2 text-[13px] text-zinc-400 hover:text-white flex items-center gap-3 transition-colors cursor-pointer"
                  >
                    <History className="w-4 h-4 text-zinc-500" />
                    <span>Limpar histórico</span>
                  </button>
                </div>

                <div className="border-t border-white/10 py-2">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                    className="w-full text-center px-4 py-2 text-[13px] text-zinc-200 hover:text-white hover:underline flex items-center justify-center gap-2 transition-colors font-medium cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Sair da FudidoFlix</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Hamburger Trigger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden p-1 text-white hover:text-zinc-300 transition-colors focus:outline-none cursor-pointer"
            aria-label="Menu"
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>
      </header>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[100] lg:hidden flex">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm animate-fade-in"
          />

          <div className="absolute top-0 right-0 h-full w-72 max-w-[82vw] bg-[#141414] border-l border-white/10 shadow-2xl flex flex-col z-10 animate-slide-in-right">
            <div className="flex justify-between items-center px-5 py-4 border-b border-white/10">
              <span className="font-brand text-2xl text-[#E50914] tracking-wider">FUDIDOFLIX</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white focus:outline-none cursor-pointer"
                aria-label="Fechar menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeProfile && (
              <div className="flex items-center gap-3 px-5 py-4 border-b border-white/10 bg-black/30 select-none">
                <div className="w-10 h-10 rounded-[4px] overflow-hidden border border-white/20 shrink-0 bg-zinc-800">
                  <img
                    src={activeProfile.avatar}
                    alt={activeProfile.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <h5 className="font-bold text-white text-sm leading-tight truncate">
                    {activeProfile.name}
                  </h5>
                  <span className="text-zinc-400 text-[11px] block">Perfil ativo</span>
                </div>
              </div>
            )}

            <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5 no-scrollbar">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleTabSelect(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full text-left text-base px-4 py-3 rounded-[4px] flex items-center transition-colors cursor-pointer border-l-[3px] ${
                      isActive
                        ? 'border-[#E50914] bg-white/10 text-white font-bold'
                        : 'border-transparent text-zinc-300 hover:bg-white/5 hover:text-white font-medium'
                    }`}
                  >
                    {item.icon}
                    <span className={item.icon ? 'ml-1.5' : ''}>{item.name}</span>
                  </button>
                );
              })}

              <div className="border-t border-white/10 my-3" />

              <p className="text-zinc-500 text-[11px] font-bold px-4 pb-1.5 uppercase tracking-wider">
                Conta & Opções
              </p>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onChangeProfile();
                }}
                className="w-full text-left px-4 py-2.5 rounded-[4px] hover:bg-white/5 text-zinc-300 flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer"
              >
                <Users className="w-4 h-4 text-zinc-400" />
                <span>Trocar perfil</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  handleTabSelect('historico');
                }}
                className="w-full text-left px-4 py-2.5 rounded-[4px] hover:bg-white/5 text-zinc-300 flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer"
              >
                <History className="w-4 h-4 text-zinc-400" />
                <span>Meu histórico</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  window.location.href = './discord/';
                }}
                className="w-full text-left px-4 py-2.5 rounded-[4px] hover:bg-rose-500/10 text-rose-300 flex items-center gap-3 text-sm font-semibold transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-rose-400" />
                <span>Cine Amor</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onClearList();
                }}
                className="w-full text-left px-4 py-2.5 rounded-[4px] hover:bg-white/5 text-zinc-400 flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-zinc-500" />
                <span>Limpar minha lista</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onClearHistory();
                }}
                className="w-full text-left px-4 py-2.5 rounded-[4px] hover:bg-white/5 text-zinc-400 flex items-center gap-3 text-sm font-medium transition-colors cursor-pointer"
              >
                <History className="w-4 h-4 text-zinc-500" />
                <span>Limpar histórico</span>
              </button>

              <div className="border-t border-white/10 my-2" />

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLogout();
                }}
                className="w-full text-left px-4 py-3 rounded-[4px] hover:bg-red-500/10 text-[#E50914] flex items-center gap-3 text-sm font-bold transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sair da FudidoFlix</span>
              </button>
            </nav>
          </div>
        </div>
      )}
    </>
  );
}
