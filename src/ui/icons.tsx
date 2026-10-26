/** One icon per step and per selectable thing, so lists, cards and search agree. */
import type { ReactNode } from 'react';
import {
  Anchor,
  ArrowUpFromLine,
  BadgeCheck,
  Box,
  Cylinder,
  Droplets,
  Grid3x3,
  LayoutGrid,
  SprayCan,
  Thermometer,
  Truck,
  UsersRound,
  Warehouse,
} from 'lucide-react';
import type { PieceStage, SelectionKind } from '@/types/factory';
import { CraneIcon } from './primitives';

export function stageIcon(stage: PieceStage, size = 16): ReactNode {
  switch (stage) {
    case 'rebar':
      return <Grid3x3 size={size} />;
    case 'moldPrep':
      return <SprayCan size={size} />;
    case 'placement':
      return <Anchor size={size} />;
    case 'casting':
      return <Droplets size={size} />;
    case 'curing':
      return <Thermometer size={size} />;
    case 'demolding':
      return <ArrowUpFromLine size={size} />;
    case 'finishing':
      return <BadgeCheck size={size} />;
    case 'storage':
      return <Warehouse size={size} />;
    case 'dispatch':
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
      return <Box size={size} />;
  }
}
