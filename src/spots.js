// Tourist-spot categories for landmarks, chosen by model type. They drive both the map layers and passport collections.
export const SPOT_CATEGORIES = [
  {
    id: 'wonders',
    title: 'Wonders',
    icon: '🕌',
    types: [
      'taj',
      'indiagate',
      'minar',
      'redfort',
      'gateway',
      'charminar',
      'hawamahal',
      'victoria',
      'palace',
      'konark',
      'statue',
      'ruins',
      'caves',
      'gumbaz',
    ],
  },
  { id: 'sacred', title: 'Sacred Trail', icon: '🛕', types: ['temple', 'gopuram', 'golden', 'stupa', 'monastery'] },
  {
    id: 'wild',
    title: 'Wild India',
    icon: '🐅',
    types: ['rhino', 'tiger', 'houseboat', 'salt', 'lake', 'dallake', 'falls', 'rootbridge', 'rock'],
  },
  { id: 'beaches', title: 'Beaches', icon: '🏖️', types: ['beach'] },
  { id: 'mountains', title: 'Mountains', icon: '🏔️', types: ['peak'] },
];

const BY_TYPE = new Map(SPOT_CATEGORIES.flatMap((c) => c.types.map((t) => [t, c.id])));

// Category id of a landmark, or null when its model type has no category.
export const spotCategory = (landmark) => BY_TYPE.get(landmark.type) ?? null;
