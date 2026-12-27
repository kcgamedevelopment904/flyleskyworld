self.onmessage = ({ data }) => {
  if (data?.type !== 'select-assets' || !Array.isArray(data.assets)) return;
  const { id, assets, cx, cz, chunkSize } = data;
  const selected = assets.filter((asset) =>
    Number.isFinite(asset.x) && Number.isFinite(asset.z) &&
    Math.floor(asset.x / chunkSize) === cx &&
    Math.floor(asset.z / chunkSize) === cz
  );
  self.postMessage({ id, assets: selected });
};
