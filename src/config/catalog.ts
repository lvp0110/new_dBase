const ROLE_IDS = ["admin", "acoustic", "hr", "sales"] as const;

export type RoleId = (typeof ROLE_IDS)[number];

type SeedApp = {
  id: string;
  title: string;
  folder: string;
  url: string;
  urlKnown: boolean;
  /** Project path under public/, for example app-logos/sound-calc.svg. */
  logo?: string;
  roles: Array<Exclude<RoleId, "admin">>;
  access?: {
    acoustic: boolean;
    hr: boolean;
    sales: boolean;
    others: boolean;
  };
};

export const SEED_APPS: SeedApp[] = [
  {
    id: "sound-calc",
    title: "Калькулятор звукоизоляции",
    folder: "ag_sound_calc/frontend",
    url: "https://partners.constrtodo.ru/calc",
    urlKnown: true,
    logo: "app-logos/sound-calc.svg",
    roles: ["acoustic"],
  },
  {
    id: "acoustic-calc",
    title: "Акустический калькулятор",
    folder: "newCalcAcostic",
    url: "https://acousticcalc.constrtodo.ru/",
    urlKnown: true,
    logo: "app-logos/acoustic-calc.svg",
    roles: ["acoustic"],
  },
  {
    id: "vibro-compare",
    title: "Сравнение виброизоляции",
    folder: "vibro_compare 17.27.06",
    url: "http://localhost:5174/vibro_compare",
    urlKnown: true,
    logo: "app-logos/vibro-compare.svg",
    roles: ["acoustic"],
  },
  {
    id: "co-worker",
    title: "Документы",
    folder: "ag_co_worker/frontend",
    url: "https://doc.constrtodo.ru/",
    urlKnown: true,
    logo: "app-logos/co-worker.svg",
    roles: ["acoustic", "sales"],
  },
  {
    id: "14fd711e-5392-4343-ac81-1adc71407b71",
    title: "Прайс",
    folder: "",
    url: "https://lvp0110.github.io/ag_prirce/",
    urlKnown: true,
    roles: ["acoustic","hr","sales"],
  access: { acoustic: true, hr: true, sales: true, others: true },
  },


];

export function isRoleId(value: string): value is RoleId {
  return (ROLE_IDS as readonly string[]).includes(value);
}
