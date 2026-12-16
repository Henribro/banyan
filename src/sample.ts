// Example tree, built with the same operations as the UI.
// It includes a marriage between first cousins (Paul and Jeanne): Jean and Marie
// are Lucien's great-grandparents twice over. That's pedigree collapse.

import { Person, Relation, Sex, Tree, addRelative, createRoot, emptyTree, updatePerson } from './model';
import { t as tr } from './i18n';

type Fields = Partial<Omit<Person, 'id' | 'sex'>>;

export function sampleTree(): Tree {
  let r = createRoot(emptyTree(), 'M');
  let t = r.tree;
  const jean = r.created!;
  t = updatePerson(t, jean, { firstName: 'Jean', lastName: 'Martin', birthDate: '1850', deathDate: '1921', birthPlace: 'Rennes' }).tree;

  const add = (anchor: string, rel: Relation, sex: Sex, fields: Fields = {}) => {
    const res = addRelative(t, anchor, rel, sex);
    t = updatePerson(res.tree, res.created!, fields).tree;
    return res.created!;
  };

  add(jean, 'parent', 'F'); // Jean's mother: unknown
  add(jean, 'spouse', 'F', { firstName: 'Marie', lastName: 'Durand', birthDate: tr('sample.about1855'), deathDate: '1930' });
  const pierre = add(jean, 'child', 'M', { firstName: 'Pierre', lastName: 'Martin', birthDate: '1878', deathDate: '1944' });
  const louise = add(pierre, 'sibling', 'F', { firstName: 'Louise', lastName: 'Martin', birthDate: '1880', deathDate: '1962' });
  const anne = add(pierre, 'spouse', 'F', { firstName: 'Anne', lastName: 'Leroy', birthDate: '1882' });
  add(anne, 'parent', 'M', { lastName: 'Leroy' }); // only his last name is known
  const paul = add(pierre, 'child', 'M', { firstName: 'Paul', lastName: 'Martin', birthDate: '1905', deathDate: '1979' });
  add(louise, 'spouse', 'M', { firstName: 'Henri', lastName: 'Petit', birthDate: '1876' });
  const jeanne = add(louise, 'child', 'F', { firstName: 'Jeanne', lastName: 'Petit', birthDate: '1907', deathDate: '1990' });

  // Paul and Jeanne, first cousins, marry: the loop closes.
  t = addRelative(t, paul, 'spouse', { existing: jeanne }).tree;

  const lucien = add(paul, 'child', 'M', { firstName: 'Lucien', lastName: 'Martin', birthDate: '1932' });
  add(lucien, 'sibling', 'F'); // a sister we know nothing about
  add(lucien, 'child', 'F', { firstName: 'Claire', birthDate: '1960', notes: tr('sample.motherUnknown') });
  return t;
}
