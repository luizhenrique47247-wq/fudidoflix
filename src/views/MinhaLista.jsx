import React, { useState, useEffect } from 'react';
import MediaCard from '../components/MediaCard';
import * as Storage from '../services/storageService';
import { Bookmark, Plus, Compass } from 'lucide-react';
import { showToast } from '../components/ToastContainer';

export default function MinhaLista({ onSelectMedia, onExplore }) {
  const [myList, setMyList] = useState([]);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'movie' | 'tv'

  const loadData = () => {
    setMyList(Storage.getMyList());
  };

  useEffect(() => {
    loadData();
    window.addEventListener('fudidoFlixStorageUpdated', loadData);
    window.addEventListener('storage', loadData);
    return () => {
      window.removeEventListener('fudidoFlixStorageUpdated', loadData);
      window.removeEventListener('storage', loadData);
    };
  }, []);

  const handleRemoveItem = (item) => {
    const itemType = item.type || item.media_type || (item.title ? 'movie' : 'tv');
    Storage.removeFromMyList(item.id, itemType);
    loadData();
    showToast('Removido da Minha Lista', 'info');
  };

  const filteredList = myList.filter((item) => {
    if (filterType === 'all') return true;
    const t = item.type || item.media_type;
    return t === filterType;
  });

  return (
    <div className="pt-24 px-4 md:px-14 pb-20 route-transition select-none min-h-[82vh] bg-[#141414] relative">
      {/* Subtle top ambient gradient */}
      <div
        className="absolute inset-x-0 top-0 h-56 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at top left, rgba(229, 9, 20, 0.08) 0%, rgba(20, 20, 20, 0) 60%)'
        }}
      />

      <div className="relative z-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 border-b border-white/10 pb-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#E50914] font-bold mb-1">
              Sua Coleção Pessoal
            </p>
            <div className="flex items-center gap-3">
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Minha lista
              </h2>
              {myList.length > 0 && (
                <span className="text-xs font-bold bg-white/10 border border-white/15 text-zinc-200 px-2.5 py-0.5 rounded-full">
                  {myList.length}
                </span>
              )}
            </div>
            <p className="text-zinc-400 text-sm mt-1">
              Seus filmes e séries salvos para assistir quando quiser.
            </p>
          </div>

          {myList.length > 0 && (
            <div className="flex items-center gap-1.5 bg-[#1d1d21] p-1 rounded-[4px] border border-white/10 self-start sm:self-auto">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'movie', label: 'Filmes' },
                { id: 'tv', label: 'Séries' }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`px-3 py-1.5 rounded-[3px] text-xs font-semibold transition-colors cursor-pointer ${
                    filterType === tab.id
                      ? 'bg-white text-black font-bold'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {myList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-20 h-20 bg-[#1c1c20] rounded-full flex items-center justify-center mb-5 border border-white/10">
              <Bookmark className="w-9 h-9 text-zinc-500" />
            </div>
            <h3 className="text-xl font-bold text-white mb-2">Sua lista está vazia</h3>
            <p className="text-zinc-400 text-sm max-w-md mb-6 leading-relaxed">
              Clique no botão <Plus className="w-4 h-4 inline text-white mx-0.5" /> em qualquer
              filme ou série para salvar seus favoritos aqui.
            </p>
            {onExplore && (
              <button
                type="button"
                onClick={onExplore}
                className="flex items-center gap-2 px-6 py-2.5 bg-white hover:bg-white/85 text-black font-bold text-sm rounded-[4px] transition-all cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                <span>Explorar catálogo</span>
              </button>
            )}
          </div>
        ) : filteredList.length === 0 ? (
          <div className="text-center py-20 text-zinc-400 text-sm">
            Nenhum item encontrado nessa categoria da sua lista.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
            {filteredList.map((item) => {
              const t = item.type || item.media_type;
              return (
                <MediaCard
                  key={`mylist-${t}-${item.id}`}
                  item={item}
                  type={t}
                  variant="portrait"
                  showRemoveButton={true}
                  onRemove={handleRemoveItem}
                  onClick={onSelectMedia}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
