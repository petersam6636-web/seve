"use client";

import {
  createContext,
  type Dispatch,
  type SetStateAction,
} from "react";

export type AppContextType = {
  authenticatedId: string | null;
  setAuthenticatedId: Dispatch<SetStateAction<string | null>>;
};

export const appContext = createContext<AppContextType | undefined>(undefined);