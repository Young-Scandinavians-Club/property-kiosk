import { getApiConfig, getSelectedProperty } from './config';
import {
  bookingsLookup as _bookingsLookup,
  bookingsList as _bookingsList,
  bookingsCalendar as _bookingsCalendar,
  propertyInfo as _propertyInfo,
  checkIn as _checkIn,
  addSignatures as _addSignatures,
  waiverLookup as _waiverLookup,
  eventsList as _eventsList,
} from './endpoints';
import type {
  AddSignaturesRequest,
  BookingsCalendarParams,
  BookingsListParams,
  BookingsLookupParams,
  CheckInRequest,
  EventsListParams,
  PropertySlug,
  WaiverLookupRequest,
} from './types';

export { request, ApiClientError } from './client';
export type { ApiClientConfig, RequestOptions } from './client';
export {
  API_BASE_URLS,
  DEFAULT_PROPERTY,
  getApiConfig,
  getBaseUrlForEnvironment,
  getSelectedProperty,
  isApiConfigured,
  setApiConfig,
  setSelectedProperty,
} from './config';
export type { ApiEnvironment, SetApiConfigInput } from './config';
export {
  bookingsLookup,
  bookingsList,
  bookingsCalendar,
  propertyInfo,
  checkIn,
  addSignatures,
  waiverLookup,
  eventsList,
} from './endpoints';

/** Params for api.bookingsList / api.bookingsCalendar; property defaults to getSelectedProperty(). */
export type BookingsListParamsOptional = Omit<BookingsListParams, 'property'> & {
  property?: PropertySlug;
};
export type BookingsCalendarParamsOptional = Omit<BookingsCalendarParams, 'property'> & {
  property?: PropertySlug;
};
/** Body for api.checkIn; property defaults to getSelectedProperty(). */
export type CheckInRequestOptional = Omit<CheckInRequest, 'property'> & { property?: PropertySlug };

/** Body for api.addSignatures; property defaults to getSelectedProperty(). */
export type AddSignaturesRequestOptional = Omit<AddSignaturesRequest, 'property'> & {
  property?: PropertySlug;
};

/** Body for api.waiverLookup; property defaults to getSelectedProperty(). */
export type WaiverLookupRequestOptional = Omit<WaiverLookupRequest, 'property'> & {
  property?: PropertySlug;
};

/** Default API instance. Injects getSelectedProperty() when property is omitted so all endpoints use the configured property. */
export const api = {
  bookingsLookup: (params: BookingsLookupParams) =>
    _bookingsLookup(getApiConfig(), {
      ...params,
      property: params.property ?? getSelectedProperty(),
    }),
  bookingsList: (params: BookingsListParamsOptional) =>
    _bookingsList(getApiConfig(), {
      ...params,
      property: params.property ?? getSelectedProperty(),
    }),
  bookingsCalendar: (params: BookingsCalendarParamsOptional) =>
    _bookingsCalendar(getApiConfig(), {
      ...params,
      property: params.property ?? getSelectedProperty(),
    }),
  propertyInfo: (property?: PropertySlug) =>
    _propertyInfo(getApiConfig(), property ?? getSelectedProperty()),
  checkIn: (body: CheckInRequestOptional) =>
    _checkIn(getApiConfig(), {
      ...body,
      property: body.property ?? getSelectedProperty(),
    }),
  addSignatures: (body: AddSignaturesRequestOptional) =>
    _addSignatures(getApiConfig(), {
      ...body,
      property: body.property ?? getSelectedProperty(),
    }),
  waiverLookup: (body: WaiverLookupRequestOptional) =>
    _waiverLookup(getApiConfig(), {
      ...body,
      property: body.property ?? getSelectedProperty(),
    }),
  eventsList: (params: EventsListParams = {}) => _eventsList(getApiConfig(), params),
};

export type {
  AddSignaturesRequest,
  ArrivalReceipt,
  ApiErrorBody,
  ApiValidationErrors,
  Booking,
  BookingGuest,
  BookingIdInput,
  BookingMember,
  BookingRoom,
  BookingsCalendarParams,
  BookingsCalendarResponse,
  BookingsListParams,
  BookingsLookupParams,
  BookingsResponse,
  CheckInRecord,
  CheckInRequest,
  CheckInResponse,
  CheckInResult,
  CheckInVehicle,
  CheckInVehicleInput,
  SignatureInput,
  SignatureMinor,
  SignatureReceipt,
  SignatureRole,
  ReturningInput,
  WaiverLookupData,
  WaiverLookupRequest,
  WaiverLookupResponse,
  WaiverPayload,
  Event,
  EventCoverImage,
  EventPricingInfo,
  EventsMeta,
  EventsListParams,
  EventsResponse,
  EventTicketTier,
  IsoDateString,
  PropertyCabinMaster,
  PropertyInfo,
  PropertyInfoResponse,
  PropertyInfoSection,
  PropertyInfoTab,
  PropertySlug,
} from './types';
