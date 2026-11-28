export interface VillageEntry {
  en: string;
  kn: string;
}

export interface CropEntry {
  key: string;
  en: string;
  kn: string;
  aliases: string[];
}

export const KARNATAKA_VILLAGES: VillageEntry[] = [
  { en: 'Challakere', kn: 'ಚಳ್ಳಕೆರೆ' },
  { en: 'Hiriyur', kn: 'ಹಿರಿಯೂರು' },
  { en: 'Chitradurga', kn: 'ಚಿತ್ರದುರ್ಗ' },
  { en: 'Chintamani', kn: 'ಚಿಂತಾಮಣಿ' },
  { en: 'Mulbagal', kn: 'ಮುಳಬಾಗಿಲು' },
  { en: 'Kolar', kn: 'ಕೋಲಾರ' },
  { en: 'Chikkaballapur', kn: 'ಚಿಕ್ಕಬಳ್ಳಾಪುರ' },
  { en: 'Gauribidanur', kn: 'ಗೌರಿಬಿದನೂರು' },
  { en: 'Kadur', kn: 'ಕಡೂರು' },
  { en: 'Arsikere', kn: 'ಅರಸೀಕೆರೆ' },
  { en: 'Hassan', kn: 'ಹಾಸನ' },
  { en: 'Belur', kn: 'ಬೇಲೂರು' },
  { en: 'Tiptur', kn: 'ತಿಪಟೂರು' },
  { en: 'Gubbi', kn: 'ಗುಬ್ಬಿ' },
  { en: 'Sira', kn: 'ಶಿರಾ' },
  { en: 'Tumakuru', kn: 'ತುಮಕೂರು' },
  { en: 'Madhugiri', kn: 'ಮಧುಗಿರಿ' },
  { en: 'Pavagada', kn: 'ಪಾವಗಡ' },
  { en: 'Byadgi', kn: 'ಬ್ಯಾಡಗಿ' },
  { en: 'Ranebennur', kn: 'ರಾಣೇಬೆನ್ನೂರು' },
  { en: 'Haveri', kn: 'ಹಾವೇರಿ' },
  { en: 'Davangere', kn: 'ದಾವಣಗೆರೆ' },
  { en: 'Honnali', kn: 'ಹೊನ್ನಾಳಿ' },
  { en: 'Harihara', kn: 'ಹರಿಹರ' },
  { en: 'Shikaripura', kn: 'ಶಿಕಾರಿಪುರ' },
  { en: 'Shivamogga', kn: 'ಶಿವಮೊಗ್ಗ' },
  { en: 'Sagara', kn: 'ಸಾಗರ' },
  { en: 'Sirsi', kn: 'ಸಿರಸಿ' },
  { en: 'Siddapura', kn: 'ಸಿದ್ದಾಪುರ' },
  { en: 'Maddur', kn: 'ಮದ್ದೂರು' },
  { en: 'Mandya', kn: 'ಮಂಡ್ಯ' },
  { en: 'Nanjangud', kn: 'ನಂಜನಗೂಡು' },
  { en: 'Gundlupet', kn: 'ಗುಂಡ್ಲುಪೇಟೆ' },
  { en: 'Mysuru', kn: 'ಮೈಸೂರು' },
  { en: 'Kushtagi', kn: 'ಕುಷ್ಟಗಿ' },
  { en: 'Gangavathi', kn: 'ಗಂಗಾವತಿ' },
  { en: 'Sindhanur', kn: 'ಸಿಂಧನೂರು' },
  { en: 'Koppal', kn: 'ಕೊಪ್ಪಳ' },
  { en: 'Gadag', kn: 'ಗದಗ' },
  { en: 'Hubballi', kn: 'ಹುಬ್ಬಳ್ಳಿ' },
  { en: 'Savadatti', kn: 'ಸವದತ್ತಿ' },
  { en: 'Gokak', kn: 'ಗೋಕಾಕ್' },
  { en: 'Bailhongal', kn: 'ಬೈಲಹೊಂಗಲ' },
  { en: 'Nipani', kn: 'ನಿಪ್ಪಾಣಿ' },
  { en: 'Belagavi', kn: 'ಬೆಳಗಾವಿ' },
  { en: 'Vijayapura', kn: 'ವಿಜಯಪುರ' },
  { en: 'Bagalkot', kn: 'ಬಾಗಲಕೋಟೆ' },
  { en: 'Kalaburagi', kn: 'ಕಲಬುರಗಿ' },
  { en: 'Bidar', kn: 'ಬೀದರ್' },
  { en: 'Raichur', kn: 'ರಾಯಚೂರು' },
  { en: 'Ballari', kn: 'ಬಳ್ಳಾರಿ' },
  { en: 'Kanakapura', kn: 'ಕನಕಪುರ' },
  { en: 'Ramanagara', kn: 'ರಾಮನಗರ' },
  { en: 'Channapatna', kn: 'ಚನ್ನಪಟ್ಟಣ' },
  { en: 'Doddaballapur', kn: 'ದೊಡ್ಡಬಳ್ಳಾಪುರ' },
  { en: 'Devanahalli', kn: 'ದೇವನಹಳ್ಳಿ' },
  { en: 'Hoskote', kn: 'ಹೊಸಕೋಟೆ' },
  { en: 'Malur', kn: 'ಮಾಲೂರು' },
  { en: 'Bangarapet', kn: 'ಬಂಗಾರಪೇಟೆ' },
];

export const MANDI_CROPS: CropEntry[] = [
  { key: 'Onion', en: 'Onion', kn: 'ಈರುಳ್ಳಿ', aliases: ['eerulli', 'ullagaddi', 'onion', 'ಈರುಳ್ಳಿ'] },
  { key: 'Tomato', en: 'Tomato', kn: 'ಟೊಮೆಟೊ', aliases: ['tomato', 'ಟೊಮೆಟೊ'] },
  { key: 'Potato', en: 'Potato', kn: 'ಬಟಾಟೆ / ಆಲೂಗಡ್ಡೆ', aliases: ['batate', 'aloo', 'potato', 'ಬಟಾಟೆ', 'ಆಲೂಗಡ್ಡೆ'] },
  { key: 'Ragi', en: 'Ragi', kn: 'ರಾಗಿ', aliases: ['ragi', 'ರಾಗಿ'] },
  { key: 'Arecanut', en: 'Arecanut', kn: 'ಅಡಿಕೆ', aliases: ['adike', 'arecanut', 'supari', 'ಅಡಿಕೆ'] },
  { key: 'Chilli', en: 'Chilli', kn: 'ಮೆಣಸಿನಕಾಯಿ', aliases: ['menasinakayi', 'chilli', 'ಮೆಣಸಿನಕಾಯಿ'] },
  { key: 'Maize', en: 'Maize', kn: 'ಮೆಕ್ಕೆಜೋಳ', aliases: ['jola', 'mekkejola', 'maize', 'ಮೆಕ್ಕೆಜೋಳ'] },
  { key: 'Groundnut', en: 'Groundnut', kn: 'ಶೇಂಗಾ', aliases: ['shenga', 'kadalekayi', 'groundnut', 'ಶೇಂಗಾ'] },
  { key: 'Tur Dal', en: 'Tur Dal', kn: 'ತೊಗರಿ', aliases: ['tur', 'togari', 'ತೊಗರಿ'] },
  { key: 'Paddy', en: 'Paddy', kn: 'ಭತ್ತ', aliases: ['bhatta', 'paddy', 'ಭತ್ತ'] },
];

export function matchVillage(input: string | { en?: string | null; kn?: string | null } | null | undefined): VillageEntry {
  if (!input) return { en: '', kn: '' };
  if (typeof input === 'object') {
    const enVal = (input.en || '').trim();
    const knVal = (input.kn || '').trim();
    const found = KARNATAKA_VILLAGES.find(
      (v) =>
        (enVal && v.en.toLowerCase() === enVal.toLowerCase()) ||
        (knVal && v.kn === knVal)
    );
    return found || { en: enVal || knVal, kn: knVal || enVal };
  }
  const q = String(input).trim().toLowerCase();
  const found = KARNATAKA_VILLAGES.find(
    (v) => v.en.toLowerCase() === q || v.kn === input
  );
  return found || { en: String(input).trim(), kn: String(input).trim() };
}

export function normalizeCrop(input: string | null | undefined): string {
  if (!input) return '';
  const q = String(input).trim().toLowerCase();
  const found = MANDI_CROPS.find(
    (c) => c.key.toLowerCase() === q || c.aliases.some((a) => q.includes(a))
  );
  return found ? found.key : String(input).trim();
}

export function getCropDisplay(cropKey: string | null | undefined): string {
  if (!cropKey) return '—';
  const found = MANDI_CROPS.find((c) => c.key.toLowerCase() === String(cropKey).toLowerCase());
  return found ? `${found.kn} / ${found.en}` : cropKey;
}
