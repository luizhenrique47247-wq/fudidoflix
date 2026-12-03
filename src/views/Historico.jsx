import React, { useState, useEffect } from 'react';
import MediaCard from '../components/MediaCard';
import * as Storage from '../services/storageService';
import { History, Trash2, Compass } from 'lucide-react';
import { showToast } from '../components/ToastContainer';

export default function Historico({ onSelectMedia, onExplore }) {
  const [continueWatching, setContinueWatching] = useState([]);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'movie' | 'tv'
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [selectedItemToRemove, setSelectedItemToRemove] = useState(null);

  const loadData = () => {
    setContinueWatching(Storage.getContinueWatchingList());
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

  const triggerRemoveConfirm = (item) => {
    setSelectedItemToRemove(item);
    setShowConfirmModal(true);
  };

  const handleConfirmRemove = () => {
    if (selectedItemToRemove) {
      Storage.removeFromContinueWatching(
        selectedItemToRemove.id,
        selectedItemToRemove.type || selectedItemToRemove.media_type
      );
      loadData();
      showToast('Removido do histórico', 'info');
    }
    setShowConfirmModal(false);
    setSelectedItemToRemove(null);
  };

  const handleClearAllHistory = () => {
    Storage.clearAllHistory();
    loadData();
    showToast('Todo o histórico foi limpo.', 'info');
  };

  const filteredItems = continueWatching.filter((item) => {
    if (filterType === 'all') return true;
    const t = item.type || item.media_type;
    return t === filterType;
  });

  return (
    <div className="pt-24 px-4 md:px-14 pb-20 route-transition select-none min-h-[82vh] bg-[#141414]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 mb-8 border-b border-white/10 pb-5">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Histórico de exibição
            </h2>
            {continueWatching.length > 0 && (
              <span className="text-xs font-bold bg-white/10 border border-white/15 text-zinc-200 px-2.5 py-0.5 rounded-full">
                {continueWatching.length}
              </span>
            )}
          </div>
          <p className="text-zinc-400 text-sm mt-1">
            Títulos que você começou a assistir recentemente.
          </p>
        </div>

        {continueWatching.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 bg-[#1d1d21] p-1 rounded-[4px] border border-white/10">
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

            <button
              type="button"
              onClick={handleClearAllHistory}
              className="flex items-center px-4 py-2 bg-[#1d1d21] hover:bg-red-500/15 text-zinc-300 hover:text-[#E50914] font-semibold rounded-[4px] border border-white/10 hover:border-red-500/30 transition-colors text-xs sm:text-sm cursor-pointer"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Limpar tudo
            </button>
          </div>
        )}
      </div>

      {continueWatching.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-20 h-20 bg-[#1c1c20] rounded-full flex items-center justify-center mb-5 border border-white/10">
            <History className="w-9 h-9 text-zinc-500" />
          </div>
          <h3 className="text-xl font-bold text-white mb-2">Seu histórico está vazio</h3>
          <p className="text-zinc-400 text-sm max-w-md mb-6 leading-relaxed">
            Os filmes e episódios que você assistir aparecerão aqui automaticamente para continuar de onde parou.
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
      ) : filteredItems.length === 0 ? (
        <div className="text-center py-20 text-zinc-400 text-sm">
          Nenhum item encontrado nessa categoria do histórico.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3.5 sm:gap-4">
          {filteredItems.map((item) => (
            <MediaCard
              key={`continue-${item.id}`}
              item={item}
              type={item.type || item.media_type}
              variant="portrait"
              showProgress={true}
              onClick={onSelectMedia}
              showRemoveButton={true}
              onRemove={triggerRemoveConfirm}
            />
          ))}
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirmModal && selectedItemToRemove && (
        <div className="fixed inset-0 z-[150] details-modal-backdrop flex items-center justify-center p-4 animate-fade-in">
          <div className="absolute inset-0" onClick={() => setShowConfirmModal(false)} />

          <div className="bg-[#181818] border border-white/15 rounded-xl shadow-[0_25px_70px_rgba(0,0,0,0.95)] w-full max-w-sm p-6 z-10 animate-scale-up">
            <h4 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-[#E50914]" /> Remover do histórico
            </h4>
            <p className="text-zinc-400 text-sm mb-6 leading-relaxed">
              Deseja remover{' '}
              <strong className="text-white">
                "{selectedItemToRemove.title || selectedItemToRemove.name}"
              </strong>{' '}
              do seu histórico de exibição?
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 py-2 bg-transparent hover:bg-white/10 text-zinc-300 hover:text-white font-semibold rounded-[4px] border border-white/20 transition-colors text-xs sm:text-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmRemove}
                className="px-5 py-2 bg-[#E50914] hover:bg-[#c11119] text-white font-bold rounded-[4px] transition-colors text-xs sm:text-sm cursor-pointer"
              >
                Remover
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
