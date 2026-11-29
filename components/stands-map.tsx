"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup, TileLayer } from "leaflet";
import type { Stand } from "@/lib/types";
import "leaflet/dist/leaflet.css";

export default function StandsMap({
  latitude,
  longitude,
  stands,
  huntableIds,
  theme,
  onPick,
  onSelect,
}: {
  latitude: number;
  longitude: number;
  stands: Stand[];
  huntableIds: string[];
  theme: "dark" | "light";
  onPick: (latitude: number, longitude: number) => void;
  onSelect: (id: string) => void;
}) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const groupRef = useRef<LayerGroup | null>(null);
  const tilesRef = useRef<TileLayer | null>(null);
  const onPickRef = useRef(onPick);
  const onSelectRef = useRef(onSelect);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    onPickRef.current = onPick;
    onSelectRef.current = onSelect;
  }, [onPick, onSelect]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !nodeRef.current || mapRef.current) return;
      const map = L.map(nodeRef.current, { zoomControl: false }).setView([latitude, longitude], 13);
      L.control.zoom({ position: "bottomright" }).addTo(map);
      map.on("click", (event) => {
        onPickRef.current(event.latlng.lat, event.latlng.lng);
      });
      mapRef.current = map;
      groupRef.current = L.layerGroup().addTo(map);
      setReady(true);
      window.setTimeout(() => map.invalidateSize(), 200);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      groupRef.current = null;
      tilesRef.current = null;
      setReady(false);
    };
    // Create the map once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      const map = mapRef.current;
      if (!map) return;
      tilesRef.current?.remove();
      const tiles = L.tileLayer(
        "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          attribution: "&copy; OpenStreetMap contributors",
          maxZoom: 19,
        },
      );
      if (cancelled) return;
      tiles.addTo(map);
      tilesRef.current = tiles;
    })();
    return () => {
      cancelled = true;
    };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      const map = mapRef.current;
      const group = groupRef.current;
      if (!map || !group) return;
      group.clearLayers();
      const area = L.circleMarker([latitude, longitude], {
        radius: 7,
        color: "#e7a23a",
        weight: 2,
        fillColor: "#e7a23a",
        fillOpacity: 0.9,
        interactive: false,
      });
      group.addLayer(area);
      for (const stand of stands) {
        const good = huntableIds.includes(stand.id);
        const icon = L.divIcon({
          className: "",
          html: `<div class="stand-pin ${good ? "is-good" : "is-off"}">${escapeHtml(stand.name.slice(0, 1).toUpperCase())}</div>`,
          iconSize: [32, 32],
        });
        const marker = L.marker([stand.latitude, stand.longitude], { icon });
        marker.on("click", (event) => {
          L.DomEvent.stopPropagation(event.originalEvent);
          onSelectRef.current(stand.id);
        });
        marker.bindTooltip(stand.name, { direction: "top", offset: [0, -12] });
        group.addLayer(marker);
      }
      if (!cancelled && stands.length > 0) {
        const bounds = L.latLngBounds([
          [latitude, longitude],
          ...stands.map((stand) => [stand.latitude, stand.longitude] as [number, number]),
        ]);
        map.fitBounds(bounds.pad(0.35), { maxZoom: 14, animate: false });
      } else if (!cancelled) {
        map.setView([latitude, longitude], 13);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [stands, huntableIds, latitude, longitude, ready]);

  return (
    <div
      ref={nodeRef}
      className={`h-full min-h-[320px] w-full ${theme === "dark" ? "map-dark" : ""}`}
    />
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return map[char] ?? char;
  });
}
