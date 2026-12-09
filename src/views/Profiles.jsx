import React, { useState, useEffect, useRef } from 'react';
import { Plus, Pencil, Trash2, X, Loader2 } from 'lucide-react';
import * as Storage from '../services/storageService';

// Preset lists of cartoon avatars ("bonequinhos")
const AVATAR_OPTIONS = [
  { id: 'av_1', url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Felix' },
  { id: 'av_2', url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Zoro' },
  { id: 'av_3', url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Luna' },
  { id: 'av_4', url: 'https://api.dicebear.com/7.x/adventurer/svg?seed=Oscar' },
  { id: 'av_5', url: 'https://api.dicebear.com/7.x/bottts/svg?seed=Buster' },
  { id: 'av_6', url: 'https://api.dicebear.com/7.x/bottts/svg?seed=Sparky' },
  { id: 'av_7', url: 'https://api.dicebear.com/7.x/lorelei/svg?seed=Mimi' },
  { id: 'av_8', url: 'https://api.dicebear.com/7.x/lorelei/svg?seed=Bella' }
];

export default function Profiles({ onSelectProfile }) {
  const [profiles, setProfiles] = useState(Storage.getProfiles());
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);

  // Add / Edit Profile States
  const [showAddModal, setShowAddModal] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  const [selectedAvatar, setSelectedAvatar] = useState(AVATAR_OPTIONS[0].url);
  const [editingProfile, setEditingProfile] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Zoom Selection State
  const [selectedProfileId, setSelectedProfileId] = useState(null);
  const [isZooming, setIsZooming] = useState(false);
  const zoomTimerRef = useRef(null);

  useEffect(() => {
    const current = Storage.getProfiles();
    setProfiles(current);
    if (current && current.length > 0) {
      setLoading(false);
    }

    Storage.initFirestoreSync();

    const handleUpdate = () => {
      const updated = Storage.getProfiles();
      setProfiles(updated);
      setLoading(false);
    };

    window.addEventListener('fudidoFlixStorageUpdated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    const timer = setTimeout(() => setLoading(false), 1500);

    return () => {
      window.removeEventListener('fudidoFlixStorageUpdated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      clearTimeout(timer);
      if (zoomTimerRef.current) clearTimeout(zoomTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showAddModal) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setConfirmDelete(false);
        setShowAddModal(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showAddModal]);

  const handleSelect = (profile) => {
    if (isZooming) return;
    if (isEditing) {
      setEditingProfile(profile);
      setNewProfileName(profile.name);
      setSelectedAvatar(profile.avatar);
      setConfirmDelete(false);
      setShowAddModal(true);
      return;
    }

    setSelectedProfileId(profile.id);
    setIsZooming(true);

    zoomTimerRef.current = setTimeout(() => {
      zoomTimerRef.current = null;
      onSelectProfile(profile);
    }, 600);
  };

  const handleAddOrEditProfile = () => {
    if (!newProfileName.trim()) return;

    if (editingProfile) {
      Storage.updateProfile(editingProfile.id, newProfileName.trim(), selectedAvatar);
      setProfiles(Storage.getProfiles());
    } else {
      const newProfile = Storage.saveProfile(newProfileName.trim(), selectedAvatar);
      if (newProfile) {
        setProfiles(Storage.getProfiles());
      }
    }

    setNewProfileName('');
    setSelectedAvatar(AVATAR_OPTIONS[0].url);
    setEditingProfile(null);
    setConfirmDelete(false);
    setShowAddModal(false);
  };

  const handleDeleteProfile = (id) => {
    Storage.deleteProfile(id);
    const remaining = Storage.getProfiles();
    setProfiles(remaining);
    if (remaining.length === 0) {
      setIsEditing(false);
    }
    setNewProfileName('');
    setSelectedAvatar(AVATAR_OPTIONS[0].url);
    setEditingProfile(null);
    setConfirmDelete(false);
    setShowAddModal(false);
  };

  const openCreateModal = () => {
    setEditingProfile(null);
    setNewProfileName('');
    setConfirmDelete(false);
    const randomAvatar = AVATAR_OPTIONS[Math.floor(Math.random() * AVATAR_OPTIONS.length)].url;
    setSelectedAvatar(randomAvatar);
    setShowAddModal(true);
  };

  return (
    <div className="min-h-screen bg-[#141414] flex flex-col justify-center items-center text-white px-4 py-20 select-none relative overflow-x-hidden overflow-y-auto font-sans">
      {/* Subtle Top-to-Bottom Netflix Ambient Vignette */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at top, rgba(229, 9, 20, 0.08) 0%, rgba(20, 20, 20, 0) 55%), linear-gradient(to bottom, rgba(0,0,0,0.65) 0%, transparent 25%)'
        }}
      />

      {/* Top-Left Brand Wordmark */}
      <header className="fixed top-0 left-0 right-0 px-6 md:px-14 py-5 z-20 pointer-events-none">
        <span className="font-brand text-[#E50914] text-3xl md:text-4xl tracking-wider">
          FUDIDOFLIX
        </span>
      </header>

      <div className="w-full max-w-4xl flex flex-col items-center z-10 animate-fade-in">
        {/* Title */}
        <h1
          className={`text-3xl sm:text-4xl md:text-5xl font-medium tracking-tight mb-10 md:mb-12 text-center text-white transition-all ${
            isZooming ? 'animate-fade-out-blur' : ''
          }`}
        >
          {isEditing ? 'Gerenciar perfis:' : 'Quem está assistindo?'}
        </h1>

        {loading && profiles.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 animate-fade-in">
            <Loader2 className="w-10 h-10 text-[#E50914] animate-spin mb-4" />
            <p className="text-zinc-400 text-sm font-medium tracking-wide">
              Carregando seus perfis...
            </p>
          </div>
        ) : (
          /* Official Netflix Square Avatar Profiles Grid */
          <div className="flex flex-wrap justify-center gap-5 sm:gap-7 md:gap-9 mb-12 md:mb-14">
            {profiles.map((profile) => {
              const isTarget = selectedProfileId === profile.id;
              return (
                <div
                  key={profile.id}
                  onClick={() => handleSelect(profile)}
                  className="flex flex-col items-center group cursor-pointer relative w-28 sm:w-32 md:w-36"
                >
                  <div
                    className={`w-28 h-28 sm:w-32 sm:h-32 md:w-36 md:h-36 rounded-md overflow-hidden border-[3px] relative transition-all duration-200 bg-zinc-800 ${
                      isTarget
                        ? 'border-white scale-105 z-50 animate-cinematic-zoom'
                        : 'border-transparent group-hover:border-white group-hover:-translate-y-1 shadow-xl'
                    } ${isZooming && !isTarget ? 'animate-fade-out-blur opacity-0 scale-90' : 'opacity-100'}`}
                  >
                    <img
                      src={profile.avatar}
                      alt={profile.name}
                      className="w-full h-full object-cover"
                    />

                    {/* Subtle inner gradient */}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent pointer-events-none" />

                    {/* Editing Overlay */}
                    {isEditing && (
                      <div className="absolute inset-0 bg-black/55 flex items-center justify-center transition-opacity">
                        <div className="p-3 rounded-full border-2 border-white/80 text-white group-hover:scale-110 transition-transform bg-black/40">
                          <Pencil className="w-5 h-5" />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Quick Edit Pencil Badge on Hover when not in Editing mode */}
                  {!isZooming && !isEditing && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingProfile(profile);
                        setNewProfileName(profile.name);
                        setSelectedAvatar(profile.avatar);
                        setConfirmDelete(false);
                        setShowAddModal(true);
                      }}
                      className="absolute top-2 right-2 p-1.5 bg-black/75 hover:bg-white hover:text-black border border-white/25 rounded-md text-zinc-300 shadow-lg transition-all duration-150 opacity-0 group-hover:opacity-100 z-30 cursor-pointer"
                      title="Editar Perfil"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Profile Name */}
                  <span
                    className={`mt-3 text-sm sm:text-base md:text-lg font-normal text-center truncate w-full transition-colors ${
                      isTarget
                        ? 'text-white font-semibold'
                        : 'text-zinc-400 group-hover:text-white'
                    } ${isZooming && !isTarget ? 'opacity-0' : 'opacity-100'}`}
                  >
                    {profile.name}
                  </span>
                </div>
              );
            })}

            {/* Add Profile Square Tile */}
            {!isEditing && profiles.length < 5 && (
              <div
                onClick={openCreateModal}
                className={`flex flex-col items-center group cursor-pointer w-28 sm:w-32 md:w-36 ${
                  isZooming ? 'animate-fade-out-blur opacity-0' : 'opacity-100'
                }`}
              >
                <div className="w-28 h-28 sm:w-32 sm:h-32 md:w-36 md:h-36 rounded-md border-[3px] border-transparent group-hover:border-white bg-transparent group-hover:bg-white/10 flex items-center justify-center transition-all duration-200 group-hover:-translate-y-1">
                  <div className="w-14 h-14 md:w-16 md:h-16 rounded-full bg-zinc-700/80 group-hover:bg-white text-zinc-300 group-hover:text-[#141414] flex items-center justify-center transition-colors">
                    <Plus className="w-9 h-9 stroke-[2.5]" />
                  </div>
                </div>
                <span className="mt-3 text-sm sm:text-base md:text-lg text-zinc-400 group-hover:text-white transition-colors font-normal text-center">
                  Adicionar perfil
                </span>
              </div>
            )}
          </div>
        )}

        {/* Classic Netflix Manage / Done Button */}
        {profiles.length > 0 && (
          <button
            onClick={() => setIsEditing(!isEditing)}
            className={`px-7 py-2 tracking-[0.15em] uppercase text-xs sm:text-sm font-medium transition-all duration-200 cursor-pointer active:scale-95 ${
              isEditing
                ? 'bg-white text-black font-bold hover:bg-[#E50914] hover:text-white border border-white hover:border-[#E50914]'
                : 'border border-zinc-500 hover:border-white text-zinc-400 hover:text-white'
            } ${isZooming ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
          >
            {isEditing ? 'Concluído' : 'Gerenciar perfis'}
          </button>
        )}
      </div>

      {/* Add / Edit Profile Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in"
          onClick={() => {
            setConfirmDelete(false);
            setShowAddModal(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#181818] border border-white/15 rounded-xl max-w-md w-full p-6 md:p-8 relative shadow-[0_25px_70px_rgba(0,0,0,0.9)] animate-scale-up"
          >
            <button
              onClick={() => {
                setConfirmDelete(false);
                setShowAddModal(false);
              }}
              className="absolute top-4 right-4 text-zinc-400 hover:text-white p-1.5 rounded-full hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Fechar"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-2xl font-bold mb-6 text-white">
              {editingProfile ? 'Editar perfil' : 'Adicionar perfil'}
            </h3>

            {/* Square Avatar Preview + Grid */}
            <div className="flex flex-col items-center mb-6">
              <div className="w-24 h-24 rounded-lg overflow-hidden border-2 border-white/80 mb-4 shadow-xl bg-zinc-800">
                <img
                  src={selectedAvatar}
                  alt="Avatar selecionado"
                  className="w-full h-full object-cover"
                />
              </div>

              <span className="text-xs text-zinc-400 mb-2.5 font-medium">
                Escolha um avatar:
              </span>
              <div className="flex flex-wrap justify-center gap-2.5 max-w-xs">
                {AVATAR_OPTIONS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setSelectedAvatar(av.url)}
                    className={`w-10 h-10 rounded-md overflow-hidden border-2 transition-all cursor-pointer bg-zinc-800 ${
                      selectedAvatar === av.url
                        ? 'border-white scale-110 shadow-md ring-2 ring-[#E50914]'
                        : 'border-transparent hover:border-white/50 opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={av.url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>

            {/* Name Input */}
            <div className="mb-6">
              <label className="block text-xs font-semibold text-zinc-400 uppercase tracking-wider mb-2">
                Nome do perfil
              </label>
              <input
                type="text"
                placeholder="Ex: Pedro, Maria, Sala..."
                value={newProfileName}
                onChange={(e) => setNewProfileName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newProfileName.trim()) {
                    handleAddOrEditProfile();
                  }
                }}
                maxLength={20}
                autoFocus
                className="w-full px-4 py-3 bg-[#26262a] border border-white/15 rounded-[4px] text-white font-medium focus:outline-none focus:border-white transition-colors text-sm"
              />
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between gap-3 pt-4 border-t border-white/10">
              {editingProfile ? (
                confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteProfile(editingProfile.id)}
                    className="px-3.5 py-2 bg-[#E50914] hover:bg-[#c11119] text-white border border-[#E50914] rounded-[4px] text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" /> Confirmar exclusão?
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3.5 py-2 bg-transparent hover:bg-red-950/50 text-zinc-400 hover:text-red-400 border border-white/10 hover:border-red-500/40 rounded-[4px] text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" /> Excluir perfil
                  </button>
                )
              ) : (
                <div />
              )}

              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    setShowAddModal(false);
                  }}
                  className="px-4 py-2 bg-transparent hover:bg-white/10 text-zinc-300 hover:text-white border border-white/20 rounded-[4px] text-xs font-semibold transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleAddOrEditProfile}
                  disabled={!newProfileName.trim()}
                  className="px-6 py-2 bg-white hover:bg-[#E50914] text-black hover:text-white disabled:opacity-40 disabled:cursor-not-allowed rounded-[4px] text-xs font-bold uppercase tracking-wider transition-colors shadow-md cursor-pointer"
                >
                  Salvar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
