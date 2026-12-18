export const capitalAssets=Object.fromEntries(['capital','hangar'].map(id=>[id,new URL(`../material/assets/capital/${id}.png`,import.meta.url).href]));
