import React from 'react'
import { Edit, SimpleForm, useListContext } from 'react-admin'
import ConferenceForm from './components/ConferenceForm'
import CustomToolBar from '../_components/CustomToolbar'
import { useConferenceContext } from './ConferenceContext'
import { defaultSelection, type ConferenceRow } from './helpers/conferenceYears'

/**
 * Each ticket, extra and add-on names its conference (on its own tab). Sending
 * these lists back would unlink any added since the form was opened.
 */
const withoutCatalog = ({
  conference_tickets: _tickets,
  conference_extras: _extras,
  registration_addons: _addons,
  ...data
}: Record<string, unknown>) => data

/**
 * Resolve filter/store conference value (often numeric entityId) to the
 * react-admin record id (documentId after withStableId).
 */
function resolveConferenceEditId(
  filterConference: unknown,
  conferences: Array<{ id?: unknown; entityId?: unknown }> | undefined
): string | number | undefined {
  const match = conferences?.find(
    (c) =>
      c.id === filterConference ||
      c.entityId === filterConference ||
      String(c.entityId) === String(filterConference) ||
      String(c.id) === String(filterConference)
  )
  // Prefer documentId-shaped record.id when we have a list match.
  if (match?.id != null && match.id !== '') {
    return match.id as string | number
  }
  if (filterConference != null && filterConference !== '') {
    return filterConference as string | number
  }
  const fallbackId = defaultSelection(
    (conferences ?? []) as unknown as ConferenceRow[]
  )?.conference
  const fallbackRow = conferences?.find(
    (c) => c.entityId === fallbackId || String(c.entityId) === String(fallbackId)
  )
  return (fallbackRow?.id as string | number | undefined) ?? fallbackId
}

const ConferenceEdit = () => {
  const { filterValues } = useListContext()
  const { conferences } = useConferenceContext()
  const editId = resolveConferenceEditId(
    filterValues?.conference,
    conferences
  )

  return (
    <Edit
      // An empty string makes react-admin fall back to "Conference" in the app bar.
      title={<span />}
      resource="conferences"
      id={editId}
      actions={false}
      redirect={false}
      transform={withoutCatalog}
    >
      <SimpleForm
        toolbar={<CustomToolBar />}
        warnWhenUnsavedChanges
        sanitizeEmptyValues
        sx={{  m: 0, p: 0 }}    
      >
        <ConferenceForm />
      </SimpleForm>
    </Edit>
  )
}

export default ConferenceEdit
