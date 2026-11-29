import { expect, test } from "vitest";
import { GroundingError, groundProfile, hasContent } from "./ground.ts";

const RESUME = `Ana Souza
Desenvolvedora Front-End · São Paulo, SP
ana@exemplo.com · (11) 98765-4321 · linkedin.com/in/ana-souza
Experiência
Acme Ltda — Desenvolvedora Front-End          mar 2021 – atual
• Migrei o painel de vendas para React e
  TypeScript, reduzindo o tempo de carregamento.
Formação
Universidade de São Paulo — Bacharelado em Ciência da Computação  2016 – 2020
Projetos
Painel Aberto — painel de indicadores públicos (2022) github.com/ana/painel
Habilidades: React, TypeScript, CSS
Idiomas: Inglês – Avançado`;

const copied = {
  name: "Ana Souza", headline: "Desenvolvedora Front-End", location: "São Paulo, SP",
  contact: { email: "ana@exemplo.com", phone: "+55 11 98765-4321", social: [{ name: "LinkedIn", url: "https://www.linkedin.com/in/ana-souza/" }] },
  work: [{ company: "Acme Ltda", title: "Desenvolvedora Front-End", start: "2021-03", end: "Atual", highlights: ["Migrei o painel de vendas para React e TypeScript, reduzindo o tempo de carregamento."], techStack: ["React", "TypeScript"] }],
  education: [{ school: "Universidade de Sao Paulo", degree: "Bacharelado em Ciência da Computação", start: "2016", end: "2020" }],
  projects: [{ name: "Painel Aberto", description: "painel de indicadores públicos", date: "2022", githubUrl: "https://github.com/ana/painel" }],
  skills: [{ name: "React", group: "Habilidades" }, { name: "CSS", group: "" }],
  languages: [{ name: "Inglês", level: "Avançado" }],
};

test("keeps every value copied from the resume, across line breaks, accents and URL schemes", () => {
  const { data, warnings } = groundProfile(copied, RESUME);
  expect(warnings).toEqual([]);
  expect(data).toMatchObject({
    name: "Ana Souza", headline: "Desenvolvedora Front-End", location: "São Paulo, SP",
    contact: { email: "ana@exemplo.com", phone: "+55 11 98765-4321", social: [{ name: "LinkedIn", url: "https://www.linkedin.com/in/ana-souza/" }] },
    work: [{ company: "Acme Ltda", start: "2021-03", end: "Present", techStack: ["React", "TypeScript"] }],
    education: [{ school: "Universidade de Sao Paulo", start: "2016", end: "2020" }],
    projects: [{ name: "Painel Aberto", date: "2022", githubUrl: "https://github.com/ana/painel", deployUrl: "" }],
    skills: [{ name: "React", group: "Habilidades" }, { name: "CSS", group: "" }],
    languages: [{ name: "Inglês", level: "Avançado" }],
  });
});

test("drops a few invented values and names each of them", () => {
  const invented = {
    ...copied,
    work: [...copied.work, { company: "Globex", title: "Tech Lead", highlights: ["Led a team of twelve engineers."] }],
    skills: [...copied.skills, { name: "Kubernetes", group: "" }],
  };
  const { data, warnings } = groundProfile(invented, RESUME);
  expect(data.work).toHaveLength(1);
  expect(data.skills).toEqual(copied.skills);
  expect(warnings).toEqual(['Left out company "Globex": it is not in the resume.', 'Left out skill "Kubernetes": it is not in the resume.']);
});

test("drops a rewritten bullet, a translated language and a year that is not in the resume", () => {
  const { data, warnings } = groundProfile({
    ...copied,
    work: [{ ...copied.work[0], start: "2019-01", highlights: [...copied.work[0]!.highlights, "Spearheaded a cross-functional redesign initiative."] }],
    languages: [{ name: "English", level: "Advanced" }],
  }, RESUME);
  expect(data.work).toEqual([expect.objectContaining({ start: "", highlights: copied.work[0]!.highlights })]);
  expect(data.languages).toEqual([]);
  expect(warnings).toHaveLength(3);
});

test("rejects a profile that is mostly invented or empty", () => {
  expect(() => groundProfile({ name: "John Smith", work: [{ company: "Initech", title: "Engineer" }], skills: [{ name: "Go" }] }, RESUME)).toThrow(GroundingError);
  expect(() => groundProfile({ name: "John Smith", work: [{ company: "Initech", title: "Engineer" }] }, RESUME)).toThrow(/values that are not in the resume, such as name "John Smith"/);
  expect(() => groundProfile({ name: "Ana Souza" }, RESUME)).toThrow("The agent found no name, experience, education or project in the resume.");
});

test("without a text to compare, keeps every value and only normalizes dates", () => {
  const { data, warnings } = groundProfile({ name: "Ana", work: [{ company: "Acme", title: "Dev", start: "03/2021", end: "current" }] }, null);
  expect(warnings).toEqual([]);
  expect(data.work).toEqual([{ company: "Acme", title: "Dev", location: "", start: "2021-03", end: "Present", highlights: [], techStack: [] }]);
});

test("a profile has content with a name and one role, course or project", () => {
  expect(hasContent({ name: "Ana", education: [{ school: "USP" }] })).toBe(true);
  expect(hasContent({ name: "Ana" })).toBe(false);
  expect(hasContent({ work: [{ company: "Acme" }] })).toBe(false);
});
