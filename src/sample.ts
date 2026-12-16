// Arbre d'exemple, construit avec les mêmes opérations que l'interface.
// Il contient un mariage entre cousins germains (Paul et Jeanne) : Jean et Marie
// sont deux fois les arrière-grands-parents de Lucien. C'est un cas d'implexe.

import { Person, Relation, Sex, Tree, addRelative, createRoot, emptyTree, updatePerson } from './model';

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

  add(jean, 'parent', 'F'); // mère de Jean : inconnue
  add(jean, 'spouse', 'F', { firstName: 'Marie', lastName: 'Durand', birthDate: 'vers 1855', deathDate: '1930' });
  const pierre = add(jean, 'child', 'M', { firstName: 'Pierre', lastName: 'Martin', birthDate: '1878', deathDate: '1944' });
  const louise = add(pierre, 'sibling', 'F', { firstName: 'Louise', lastName: 'Martin', birthDate: '1880', deathDate: '1962' });
  const anne = add(pierre, 'spouse', 'F', { firstName: 'Anne', lastName: 'Leroy', birthDate: '1882' });
  add(anne, 'parent', 'M', { lastName: 'Leroy' }); // on ne connaît que son nom
  const paul = add(pierre, 'child', 'M', { firstName: 'Paul', lastName: 'Martin', birthDate: '1905', deathDate: '1979' });
  add(louise, 'spouse', 'M', { firstName: 'Henri', lastName: 'Petit', birthDate: '1876' });
  const jeanne = add(louise, 'child', 'F', { firstName: 'Jeanne', lastName: 'Petit', birthDate: '1907', deathDate: '1990' });

  // Paul et Jeanne, cousins germains, se marient : la boucle se referme.
  t = addRelative(t, paul, 'spouse', { existing: jeanne }).tree;

  const lucien = add(paul, 'child', 'M', { firstName: 'Lucien', lastName: 'Martin', birthDate: '1932' });
  add(lucien, 'sibling', 'F'); // une sœur dont on ne sait rien
  add(lucien, 'child', 'F', { firstName: 'Claire', birthDate: '1960', notes: "Mère inconnue." });
  return t;
}
