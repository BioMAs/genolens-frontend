'use client';

/**
 * L'étude d'une nouvelle analyse : une étude existante (pré-choisie par `?project=`), ou le nom
 * d'une nouvelle.
 *
 * Une nouvelle étude n'est PAS créée à l'ouverture de la page, ni à la frappe du nom : seulement
 * quand elle devient nécessaire — au premier fichier choisi, à la première importation GEO —, par
 * `ensureStudy`, avec la requête de la création de projet (`POST /projects/` par
 * `useCreateProject`). Une page abandonnée ne laisse ainsi pas d'étude vide derrière elle.
 *
 * `ensureStudy` rend l'identifiant de l'étude, ou `null` quand il n'y en a pas : nom manquant
 * (le champ reçoit le focus) ou création refusée (plafond de projets, erreur). Le motif est dans
 * `problem`, que la page affiche à côté du choix ; l'envoi qui l'a demandée s'arrête là.
 *
 * Le choix courant est aussi tenu dans une référence : un envoi lancé juste avant la création
 * garde la fonction de son rendu, et doit pourtant voir l'étude créée plutôt qu'en créer une
 * seconde. Deux demandes simultanées partagent la même création.
 *
 * Le choix se fige (`bound`) dès qu'`ensureStudy` remet un identifiant pour un envoi, AVANT la
 * réponse du serveur : le fichier part dans cette étude, et changer d'étude pendant l'envoi le
 * laisserait derrière (la page le chercherait dans la liste d'une autre étude). Une fois figé,
 * `setChoice` ne change plus rien.
 */

import { useCallback, useRef, useState } from 'react';
import axios from 'axios';
import { useQueryClient } from '@tanstack/react-query';
import { useCreateProject } from '@/hooks/useProjects';

export type StudyChoice = { kind: 'existing'; id: string } | { kind: 'new'; name: string };

export interface StudyProblem {
  message: string;
  /** Le plafond de projets du plan : la page propose de changer de plan. */
  limitReached: boolean;
}

/** Le motif d'un refus de création, dans les mots de la fenêtre de création de projet. */
function creationProblem(err: unknown): StudyProblem {
  if (axios.isAxiosError(err) && err.response?.status === 403) {
    const detail = err.response.data?.detail;
    if (detail?.error === 'project_limit_reached') {
      return {
        message: `Project limit reached (${detail.current_count}/${detail.max_projects}). Upgrade your plan to create more projects.`,
        limitReached: true,
      };
    }
  }
  return { message: 'Could not create the study. Please try again.', limitReached: false };
}

export function useStudyChoice(initialProjectId?: string) {
  const { mutateAsync: createProject } = useCreateProject();
  const queryClient = useQueryClient();
  const initial: StudyChoice = initialProjectId
    ? { kind: 'existing', id: initialProjectId }
    : { kind: 'new', name: '' };
  const [choice, setChoiceState] = useState<StudyChoice>(initial);
  const choiceRef = useRef<StudyChoice>(initial);
  const pending = useRef<Promise<string | null> | null>(null);
  const [problem, setProblem] = useState<StudyProblem | null>(null);
  const [creating, setCreating] = useState(false);
  const boundRef = useRef(false);
  const [bound, setBound] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  /** Fige le choix sur l'étude qui va recevoir un envoi, et la remet. */
  const bindTo = useCallback((id: string) => {
    boundRef.current = true;
    setBound(true);
    return id;
  }, []);

  const setChoice = useCallback((next: StudyChoice) => {
    if (boundRef.current) return;
    choiceRef.current = next;
    // Un autre choix n'hérite pas d'une création en cours ou passée.
    pending.current = null;
    setProblem(null);
    setChoiceState(next);
  }, []);

  const ensureStudy = useCallback(async (): Promise<string | null> => {
    const current = choiceRef.current;
    if (current.kind === 'existing') return bindTo(current.id);
    if (pending.current) return pending.current;

    const name = current.name.trim();
    if (!name) {
      setProblem({ message: 'Name the new study first', limitReached: false });
      nameInputRef.current?.focus();
      return null;
    }

    setProblem(null);
    setCreating(true);
    const attempt = createProject({ name, description: '' })
      .then(
        (project) => {
          const created: StudyChoice = { kind: 'existing', id: project.id };
          choiceRef.current = created;
          setChoiceState(created);
          // Comme la fenêtre de création : l'abonnement compte les projets.
          void queryClient.invalidateQueries({ queryKey: ['subscription'] });
          return bindTo(project.id);
        },
        (err: unknown) => {
          pending.current = null;
          setProblem(creationProblem(err));
          return null;
        }
      )
      .finally(() => setCreating(false));
    pending.current = attempt;
    return attempt;
  }, [bindTo, createProject, queryClient]);

  return { choice, setChoice, ensureStudy, problem, creating, bound, nameInputRef };
}
