import React from 'react';
import NetflixHoverCard from './NetflixHoverCard';

export default function MediaCard({
  item,
  type,
  variant = 'portrait',
  showProgress = false,
  onClick,
  onPlayItem,
  showRemoveButton,
  onRemove
}) {
  return (
    <NetflixHoverCard
      item={item}
      type={type}
      variant={variant}
      showProgress={showProgress}
      onClickItem={onClick}
      onPlayItem={onPlayItem}
      showRemoveButton={showRemoveButton}
      onRemove={onRemove}
    />
  );
}
