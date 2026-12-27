export const TEAM_FAMILIES = [
  { id: 0, name: 'Red', family: 'reds', ink: '#8b1e1e' },
  { id: 1, name: 'Blue', family: 'blues', ink: '#1c3f8b' },
  { id: 2, name: 'Purple', family: 'purples', ink: '#5b2a86' },
  { id: 3, name: 'Green', family: 'greens', ink: '#1f6b32' },
  { id: 4, name: 'Orange', family: 'oranges', ink: '#b85a12' },
  { id: 5, name: 'Teal', family: 'teals', ink: '#0f6d6a' },
  { id: 6, name: 'Pink', family: 'pinks', ink: '#a12662' },
  { id: 7, name: 'Brown', family: 'browns', ink: '#6d4a1f' },
];

const SHADES = {
  0: [
    { fill: '#f4b4b4', hatchAngle: 18, label: '1' },
    { fill: '#e23b3b', hatchAngle: 48, label: '2' },
    { fill: '#9e1515', hatchAngle: 78, label: '3' },
    { fill: '#5c0d0d', hatchAngle: 108, label: '4' },
    { fill: '#ffd0c8', hatchAngle: 138, label: '5' },
  ],
  1: [
    { fill: '#b9d4f5', hatchAngle: 22, label: '1' },
    { fill: '#3d7ee0', hatchAngle: 52, label: '2' },
    { fill: '#1a4aa8', hatchAngle: 82, label: '3' },
    { fill: '#0d2a66', hatchAngle: 112, label: '4' },
    { fill: '#d7e8ff', hatchAngle: 142, label: '5' },
  ],
  2: [
    { fill: '#ddc4f2', hatchAngle: 16, label: '1' },
    { fill: '#9a4fd4', hatchAngle: 46, label: '2' },
    { fill: '#6a2a9c', hatchAngle: 76, label: '3' },
    { fill: '#3d165c', hatchAngle: 106, label: '4' },
    { fill: '#f0e0ff', hatchAngle: 136, label: '5' },
  ],
  3: [
    { fill: '#bfe6b8', hatchAngle: 20, label: '1' },
    { fill: '#3ea34a', hatchAngle: 50, label: '2' },
    { fill: '#1f6e2c', hatchAngle: 80, label: '3' },
    { fill: '#0f3d18', hatchAngle: 110, label: '4' },
    { fill: '#def6d4', hatchAngle: 140, label: '5' },
  ],
  4: [
    { fill: '#ffd7a3', hatchAngle: 24, label: '1' },
    { fill: '#f08a1a', hatchAngle: 54, label: '2' },
    { fill: '#c45e08', hatchAngle: 84, label: '3' },
    { fill: '#7a3904', hatchAngle: 114, label: '4' },
    { fill: '#ffe9c8', hatchAngle: 144, label: '5' },
  ],
  5: [
    { fill: '#b7ece8', hatchAngle: 14, label: '1' },
    { fill: '#2bb3ad', hatchAngle: 44, label: '2' },
    { fill: '#0f7a76', hatchAngle: 74, label: '3' },
    { fill: '#084744', hatchAngle: 104, label: '4' },
    { fill: '#d8faf7', hatchAngle: 134, label: '5' },
  ],
  6: [
    { fill: '#f7c1dc', hatchAngle: 26, label: '1' },
    { fill: '#e0458f', hatchAngle: 56, label: '2' },
    { fill: '#b01d64', hatchAngle: 86, label: '3' },
    { fill: '#6d1040', hatchAngle: 116, label: '4' },
    { fill: '#ffe0ef', hatchAngle: 146, label: '5' },
  ],
  7: [
    { fill: '#e6d0a8', hatchAngle: 12, label: '1' },
    { fill: '#c4923a', hatchAngle: 42, label: '2' },
    { fill: '#8a6230', hatchAngle: 72, label: '3' },
    { fill: '#4f3516', hatchAngle: 102, label: '4' },
    { fill: '#f3e6c8', hatchAngle: 132, label: '5' },
  ],
};

export function shadesForTeam(teamId, colorCount) {
  const shades = SHADES[teamId] || SHADES[0];
  return shades.slice(0, colorCount).map((shade, index) => ({
    ...shade,
    index,
    teamId,
  }));
}

export function shadeStyle(teamId, shade, colorCount) {
  return shadesForTeam(teamId, colorCount)[shade];
}
