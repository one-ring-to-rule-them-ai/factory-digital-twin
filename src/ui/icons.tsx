/** One icon per step and per selectable thing, so lists, cards and search agree. */
import type { ReactNode } from 'react';
import { Anchor, ArrowUpFromLine, Box, Cylinder, Droplets, Grid3x3, LayoutGrid, PackageOpen, Scissors, Thermometer, Truck, UserRound, UsersRound, Warehouse } from 'lucide-react';
import type { PieceStage, SelectionKind } from '@/types/factory';
import { CraneIcon } from './primitives';

export function stageIcon(stage: PieceStage, size = 16): ReactNode {
  switch (stage) {
    case 'receiving':
      return <PackageOpen size={size} />;
    case 'cutting':
      return <Scissors size={size} />;
    case 'cage':
      return <Grid3x3 size={size} />;
    case 'intoMold':
      return <Anchor size={size} />;
    case 'pouring':
      return <Droplets size={size} />;
    case 'curing':
      return <Thermometer size={size} />;
    case 'stacking':
      return <ArrowUpFromLine size={size} />;
    case 'stacked':
      return <Warehouse size={size} />;
    case 'shipping':
    case 'delivered':
      return <Truck size={size} />;
    case 'planned':
      return <Box size={size} />;
  }
}

export function kindIcon(kind: SelectionKind, size = 16): ReactNode {
  switch (kind) {
    case 'station':
      return <LayoutGrid size={size} />;
    case 'crane':
      return <CraneIcon size={size} />;
    case 'mold':
      return <LayoutGrid size={size} />;
    case 'crew':
      return <UsersRound size={size} />;
    case 'truck':
      return <Truck size={size} />;
    case 'batchingPlant':
      return <Cylinder size={size} />;
    case 'piece':
    case 'sitePiece':
      return <Box size={size} />;
    case 'siteCrane':
      return <CraneIcon size={size} />;
    case 'person':
      return <UserRound size={size} />;
  }
}
