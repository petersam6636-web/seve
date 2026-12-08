"use client";

import { useState, type ReactNode } from "react";
import { appContext } from "./appContext";

export default function ContextFile({
  children,
}: {
  children: ReactNode;
}) {
  const [authenticatedId, setAuthenticatedId] = useState<string | null>(null);

  return (
    <appContext.Provider
      value={{
        authenticatedId,
        setAuthenticatedId,
      }}
    >
      {children}
    </appContext.Provider>
  );
}