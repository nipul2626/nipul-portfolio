"use client";

import { Component, type ReactNode } from "react";

/** Contains a failed scene or asset so the rest of the site keeps working. */
export class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("[stage]", error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
