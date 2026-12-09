import React, { useState, useEffect, useMemo } from 'react';
import MediaCard from '../components/MediaCard';
import * as Storage from '../services/storageService';
import { History, Trash2, Compass } from 'lucide-react';
import { showToast } from '../components/ToastContainer';

export default function Historico({ onSelectMedia, onExplore }) {
  const [continueWatching, setContinueWatching] = useState([]);
  const [watchedHistory, setWatchedHistory] = useState([]);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'in_progress' | 'completed' | 'movie' | 'tv'
  const [confirmAction, setConfirmAction] = useState(null); // null | { kind: 'single', item } | { kind: 'all' }

  const loadData = () => {
    setContinueWatching(Storage.getContinueWatchingList());
    setWatchedHistory(Storage.getWatchedHistory());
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

  const combinedItems = useMemo(() => {
    const map = new Map();
    for (const item of continueWatching) {
      const t = item.type || item.media_type || (item.title ? 'movie' : 'tv');
      map.set(`${t}-${item.id}`, { ...item, type: t, _status: 'in_progress' });
    }
    for (const item of watchedHistory) {
      const t = item.type || item.media_type || (item.title ? 'movie' : 'tv');
      const k = `${t}-${item.id}`;
      if (!map.has(k)) {
        map.set(k, { ...item, type: t, _status: item.completed ? 'completed' : 'watched' });
      }
    }
    return Array.from(map.values());
  }, [continueWatching, watchedHistory]);

  const handleConfirmModal = () => {
    if (!confirmAction) return;
    if (confirmAction.kind === 'all') {
      Storage.clearAllHistory();
      loadData();
      showToast('Todo o histórico foi limpo.', 'info');
    } else if (confirmAction.kind === 'single' && confirmAction.item) {
      const target = confirmAction.item;
      const t = target.type || target.media_type;
      Storage.removeFromContinueWatching(target.id, t);
      loadData();
      showToast('Removido do histórico', 'info');
    }
    setConfirmAction(null);
  };

  const filteredItems = combinedItems.filter((item) => {
    if (filterType === 'all') return true;
    if (filterType === 'in_progress') return item._status === 'in_progress';
    if (filterType === 'completed') return item._status === 'completed';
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
            {combinedItems.length > 0 && (
              <span className="text-xs font-bold bg-white/10 border border-white/15 text-zinc-200 px-2.5 py-0.5 rounded-full">
                {combinedItems.length}
              </span>
            )}
          </div>
          <p className="text-zinc-400 text-sm mt-1">
            Títulos em andamento e já assistidos recentemente neste perfil.
          </p>
        </div>

        {combinedItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap items-center gap-1 bg-[#1d1d21] p-1 rounded-[4px] border border-white/10">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'in_progress', label: 'Em andamento' },
                { id: 'completed', label: 'Concluídos' },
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
              onClick={() => setConfirmAction({ kind: 'all' })}
              className="flex items-center px-4 py-2 bg-[#1d1d21] hover:bg-red-500/15 text-zinc-300 hover:text-[#E50914] font-semibold rounded-[4px] border border-white/10 hover:border-red-500/30 transition-colors text-xs sm:text-sm cursor-pointer"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Limpar tudo
            </button>
          </div>
        )}
      </div>

      {combinedItems.length === 0 ? (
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
          {filteredItems.map((item) => {
            const t = item.type || item.media_type;
            return (
              <MediaCard
                key={`history-${t}-${item.id}`}
                item={item}
                type={t}
                variant="portrait"
                showProgress={item._status === 'in_progress'}
                onClick={onSelectMedia}
                showRemoveButton={true}
                onRemove={(target) => setConfirmAction({ kind: 'single', item: target })}
              />
            );
          })}
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-[150] details-modal-backdrop flex items-center justify-center p-4 animate-fade-in">
          <div className="absolute inset-0" onClick={() => setConfirmAction(null)} />

          <div className="bg-[#181818] border border-white/15 rounded-xl shadow-[0_25px_70px_rgba(0,0,0,0.95)] w-full max-w-sm p-6 z-10 animate-scale-up">
            <h4 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-[#E50914]" />
              {confirmAction.kind === 'all' ? 'Limpar todo o histórico' : 'Remover do histórico'}
            </h4>
            <p className="text-zinc-400 text-sm mb-6 leading-relaxed">
              {confirmAction.kind === 'all' ? (
                'Deseja apagar permanentemente todos os títulos em andamento, histórico e episódios assistidos deste perfil?'
              ) : (
                <>
                  Deseja remover{' '}
                  <strong className="text-white">
                    "{confirmAction.item?.title || confirmAction.item?.name}"
                  </strong>{' '}
                  do seu histórico de exibição?
                </>
              )}
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 bg-transparent hover:bg-white/10 text-zinc-300 hover:text-white font-semibold rounded-[4px] border border-white/20 transition-colors text-xs sm:text-sm cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmModal}
                className="px-5 py-2 bg-[#E50914] hover:bg-[#c11119] text-white font-bold rounded-[4px] transition-colors text-xs sm:text-sm cursor-pointer"
              >
                {confirmAction.kind === 'all' ? 'Limpar tudo' : 'Remover'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
