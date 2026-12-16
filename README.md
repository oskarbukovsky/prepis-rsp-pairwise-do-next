# RSP Pairwise – frontend

Statická webová aplikace v češtině pro tvorbu pairwise testovacích scénářů. Umožňuje spravovat modely systému, jejich parametry a hodnoty a generovat sady testů s pokrytím 2-way až 6-way. Výpočet běží v samostatném Web Workeru, takže neblokuje uživatelské rozhraní.

## Funkce

- Vytváření a úprava modelů, parametrů a jejich hodnot.
- Generování, zobrazení a ukládání sad testů; výpočet lze zrušit.
- Import modelů ve formátu JSON nebo XML.
- Import sad scénářů ve formátu CSV, JSON nebo XML.
- Export modelů do JSON nebo XML a sad do CSV, JSON nebo XML.
- Přihlášení a registrace pro práci s daty uloženými přes backend API.
- Hostovský režim bez přihlášení.

Aplikace omezuje model na 100 parametrů a každý parametr na 100 hodnot. Hostovská data existují pouze v paměti stránky a po obnovení stránky se smažou; před opuštěním stránky je exportujte. Přihlášená data se ukládají přes API.

## Požadavky

- Node.js
- pnpm (verze uvedená v `package.json`, spravovaná přes Corepack)
- Pro přihlášení a ukládání dat dostupné backend API

## Vývoj

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Vývojový server Next.js poběží na `http://localhost:3000`. Frontend volá API relativní cestou `/api`; pro přihlášení a práci s uloženými daty proto musí být API dostupné na stejném originu. Bez něj lze rozhraní používat v hostovském režimu. Při odděleném vývoji nastavte reverzní proxy tak, aby požadavky `/api` předávala backendu.

## Produkční build

```sh
corepack pnpm build
```

Build vytvoří statický export v adresáři `out/`. Ten lze nasadit na statický webový server. V nasazení s backendem zkopírujte obsah `out/` do adresáře, ze kterého Go podává statické soubory (v backendovém Compose nastavení je to `backend/deployment/go/web/`). API musí být dostupné pod `/api` na stejném originu jako frontend. Pro přihlášení používejte HTTPS, protože session cookies jsou zabezpečené.

## Struktura

- `app/` – Next.js App Router, globální styly a vstupní stránka.
- `components/rsp-pairwise-api.tsx` – stav aplikace, volání API a generování scénářů.
- `components/rsp-pairwise-view.tsx` – uživatelské rozhraní.
- `lib/api.ts` – klient backendového API.
- `lib/pairwise-files.ts` – validace, import a export modelů a sad scénářů.

## Technologie

Next.js s Reactem a TypeScriptem, Tailwind CSS a komponentami shadcn/ui. Projekt je nakonfigurován pro statický export v `next.config.mjs`.
