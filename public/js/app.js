(() => {
  const refreshInterval = 5000;
  const map = L.map('map').setView([0, 0], 2);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);

  const marker = L.marker([0, 0]);
  const route = L.polyline([], { color: '#2878d0', weight: 4, opacity: 0.8 }).addTo(map);
  let hasCentered = false;
  let isRefreshing = false;
  let isClearing = false;
  let displayVersion = 0;

  const elements = {
    latitude: document.getElementById('latitude'),
    longitude: document.getElementById('longitude'),
    accuracy: document.getElementById('accuracy'),
    updatedAt: document.getElementById('updated-at'),
    speed: document.getElementById('speed'),
    status: document.getElementById('connection-status'),
    clearHistory: document.getElementById('clear-history')
  };

  function setStatus(message, failed = false) {
    elements.status.textContent = message;
    elements.status.classList.toggle('error', failed);
  }

  async function getJson(url) {
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`);
    }
    return response.json();
  }

  function distanceMeters(a, b) {
    const radians = (degrees) => degrees * Math.PI / 180;
    const latitudeDelta = radians(b.latitude - a.latitude);
    const longitudeDelta = radians(b.longitude - a.longitude);
    const latitudeA = radians(a.latitude);
    const latitudeB = radians(b.latitude);
    const haversine = Math.sin(latitudeDelta / 2) ** 2
      + Math.cos(latitudeA) * Math.cos(latitudeB) * Math.sin(longitudeDelta / 2) ** 2;
    const boundedHaversine = Math.min(1, Math.max(0, haversine));
    return 6371000 * 2 * Math.atan2(
      Math.sqrt(boundedHaversine),
      Math.sqrt(1 - boundedHaversine)
    );
  }

  function updateSpeed(locations) {
    if (locations.length < 2) {
      elements.speed.textContent = '--';
      return;
    }

    const previous = locations[locations.length - 2];
    const latest = locations[locations.length - 1];
    const elapsedSeconds = latest.timestamp - previous.timestamp;
    const poorAccuracy = [previous.accuracy, latest.accuracy]
      .some((accuracy) => accuracy !== null && accuracy > 100);
    if (elapsedSeconds <= 0 || poorAccuracy) {
      elements.speed.textContent = '--';
      return;
    }

    const speedKmh = distanceMeters(previous, latest) / elapsedSeconds * 3.6;
    elements.speed.textContent = `${speedKmh.toFixed(1)} km/h`;
  }

  function clearDisplay() {
    route.setLatLngs([]);
    if (map.hasLayer(marker)) map.removeLayer(marker);
    hasCentered = false;
    elements.latitude.textContent = '--';
    elements.longitude.textContent = '--';
    elements.accuracy.textContent = '--';
    elements.updatedAt.textContent = '--';
    elements.speed.textContent = '--';
  }

  async function refreshLatest(version) {
    const latest = await getJson('/api/location');
    if (version !== displayVersion) return;
    if (!latest) {
      clearDisplay();
      return;
    }

    const position = [latest.latitude, latest.longitude];
    marker.setLatLng(position);
    if (!map.hasLayer(marker)) marker.addTo(map);
    if (!hasCentered) {
      map.setView(position, 15);
      hasCentered = true;
    }

    elements.latitude.textContent = latest.latitude.toFixed(6);
    elements.longitude.textContent = latest.longitude.toFixed(6);
    elements.accuracy.textContent = latest.accuracy === null
      ? '--'
      : `${latest.accuracy.toFixed(1)} m`;
    elements.updatedAt.textContent = new Date(latest.timestamp * 1000).toLocaleString();
  }

  async function refreshHistory(version) {
    const result = await getJson('/api/history');
    if (version !== displayVersion) return;
    route.setLatLngs(result.locations.map((location) => [
      location.latitude,
      location.longitude
    ]));
    updateSpeed(result.locations);
  }

  async function refresh() {
    if (isRefreshing || isClearing) return;
    isRefreshing = true;
    const version = displayVersion;
    const results = await Promise.allSettled([
      refreshLatest(version),
      refreshHistory(version)
    ]);
    isRefreshing = false;
    const failed = results.some((result) => result.status === 'rejected');
    if (version === displayVersion && !isClearing) {
      setStatus(failed ? '更新に失敗しました' : '接続中 · 自動更新', failed);
    }
  }

  elements.clearHistory.addEventListener('click', async () => {
    if (!window.confirm('すべての移動履歴を削除します。この操作は元に戻せません。')) {
      return;
    }

    isClearing = true;
    displayVersion += 1;
    elements.clearHistory.disabled = true;
    try {
      const response = await fetch('/api/history', {
        method: 'DELETE',
        headers: { Accept: 'application/json' }
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || `Request failed (${response.status})`);
      }

      clearDisplay();
      setStatus(`全履歴を削除しました（${result.deletedCount}件）`);
    } catch (error) {
      console.error('Unable to delete location history:', error);
      setStatus('全履歴の削除に失敗しました', true);
    } finally {
      elements.clearHistory.disabled = false;
      isClearing = false;
    }
  });

  refresh();
  window.setInterval(refresh, refreshInterval);
})();
