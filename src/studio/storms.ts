/** Hurricane seasons since 2004 from NHC's best tracks: past ones ship with the app, this one is refreshed by the data job. */
import type { Colors } from "@/lib/colors/pick";
import { getJson } from "./fetch";
import { stepsOf } from "./maps/palettes";

/** Hours since 1970, latitude, longitude, knots, millibars (0 unknown), 1 while tropical. */
export type Fix = [number, number, number, number, number, number];
export type Storm = { id: string; name: string; peak: number; mb: number | null; first: number; last: number; ace: number; track: Fix[] };
export type Basin = "al" | "ep";
export const FIRST_SEASON = 2004;
type File = { year: number; made: number; storms: Storm[] };

export async function loadSeason(year: number): Promise<Storm[]> {
  const live = `https://raw.githubusercontent.com/JeremyJ614/Command/data/storms/${year}.json`, own = `/storms/${year}.json`, what = "The hurricane archive";
  const recent = year >= new Date().getUTCFullYear() - 1;
  const file = recent ? await getJson<File>(live, what, 30).catch(() => getJson<File>(own, what, 1440)) : await getJson<File>(own, what, 1440);
  return file.storms;
}
export const inBasin = (storms: Storm[], basin: Basin) => storms.filter((s) => s.id.startsWith(basin));

/** Lowest wind of each strength, in knots, in the order of the "hurricane" palette. */
const FROM = [0, 34, 64, 83, 96, 113, 137], SHORT = ["Depression", "Tropical Storm", "Category 1", "Category 2", "Category 3", "Category 4", "Category 5"];
export const tierOf = (kt: number) => FROM.reduce((k, v, i) => (kt >= v ? i : k), 0);
export const strengthName = (kt: number) => SHORT[tierOf(kt)];
export const strengthColors = (colors?: Colors) => stepsOf("hurricane", colors).map((s) => s.color);
/** Miles per hour to the nearest 5, the way NHC prints it. */
export const windMph = (kt: number) => Math.round((kt * 1.15078) / 5) * 5;

/** NHC's six rotating name lists, 2026 first. */
const LISTS: Record<Basin, string[]> = {
  al: [
    "Arthur Bertha Cristobal Dolly Edouard Fay Gonzalo Hanna Isaias Josephine Kyle Leah Marco Nana Omar Paulette Rene Sally Teddy Vicky Wilfred",
    "Ana Bill Claudette Danny Elsa Fred Grace Henri Imani Julian Kate Larry Mindy Nicholas Odette Peter Rose Sam Teresa Victor Wanda",
    "Alex Bonnie Colin Danielle Earl Farrah Gaston Hermine Idris Julia Karl Lisa Martin Nicole Owen Paula Richard Shary Tobias Virginie Walter",
    "Arlene Bret Cindy Don Emily Franklin Gert Harold Idalia Jose Katia Lee Margot Nigel Ophelia Philippe Rina Sean Tammy Vince Whitney",
    "Alberto Brianna Chris Debby Ernesto Francine Gordon Holly Isaac Joyce Kirk Leslie Miguel Nadine Oscar Patty Rafael Sara Tony Valerie William",
    "Andrea Barry Chantal Dexter Erin Fernand Gabrielle Humberto Imelda Jerry Karen Lorenzo Molly Nestor Olga Pablo Rebekah Sebastien Tanya Van Wendy",
  ],
  ep: [
    "Amanda Boris Cristina Douglas Elida Fausto Genevieve Hernan Iselle Julio Karina Lowell Marie Norbert Odalys Polo Rachel Simon Trudy Vance Winnie Xavier Yolanda Zeke",
    "Andres Blanca Carlos Dolores Enrique Felicia Guillermo Hilda Ignacio Jimena Kevin Linda Marty Nora Olaf Pamela Rick Sandra Terry Vivian Waldo Xina York Zelda",
    "Agatha Blas Celia Darby Estelle Frank Georgette Howard Ivette Javier Kay Lester Madeline Newton Orlene Paine Roslyn Seymour Tina Virgil Winifred Xavier Yolanda Zeke",
    "Adrian Beatriz Calvin Debora Eugene Fernanda Greg Hilary Irwin Jova Kenneth Lidia Max Norma Otilio Pilar Ramon Selma Todd Veronica Wiley Xina York Zelda",
    "Aletta Bud Carlotta Daniel Emilia Fabio Gilma Hector Ileana Jake Kristy Lane Miriam Norman Olivia Paul Rosa Sergio Tara Vicente Willa Xavier Yolanda Zeke",
    "Alvin Barbara Cosme Dalila Erick Flossie Gil Henriette Ivo Juliette Kiko Lorena Mario Narda Octave Priscilla Raymond Sonia Tico Velma Wallis Xina York Zelda",
  ],
};
export type NameRow = { name: string; storm: Storm | null; retired: boolean };
/** Every name of a season (2021 on) in order. A past name missing from the list six years on was retired. */
export function seasonNames(basin: Basin, year: number, storms: Storm[]): NameRow[] {
  const named = storms.filter((s) => s.peak >= 34 && s.name), used = new Map(named.map((s) => [s.name.toLowerCase(), s]));
  return LISTS[basin][(((year - 2026) % 6) + 6) % 6].split(" ").map((name) => {
    const own = used.get(name.toLowerCase());
    if (own) return { name, storm: own, retired: false };
    const gone = year < 2026 ? named.find((s) => s.name[0] === name[0]) : undefined;
    return gone ? { name: gone.name, storm: gone, retired: true } : { name, storm: null, retired: false };
  });
}
