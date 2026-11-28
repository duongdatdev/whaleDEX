'use client';

import {
  createContext,
  useContext,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { startDemoTrading, type DemoTrading } from '../lib/demo-spot-orders';

type DemoWalletState = [DemoTrading, Dispatch<SetStateAction<DemoTrading>>];
const DemoWallet = createContext<DemoWalletState | null>(null);

export function DemoWalletProvider({ children }: { children: ReactNode }) {
  const wallet = useState(startDemoTrading);
  return <DemoWallet.Provider value={wallet}>{children}</DemoWallet.Provider>;
}

export function useDemoWallet() {
  const wallet = useContext(DemoWallet);
  if (!wallet) throw new Error('DemoWalletProvider is required');
  return wallet;
}
