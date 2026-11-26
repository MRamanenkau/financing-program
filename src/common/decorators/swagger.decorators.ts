import type { Type } from '@nestjs/common';

import { applyDecorators } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  getSchemaPath,
} from '@nestjs/swagger';

import type { BaseError } from '../../error-handler/errors/_base.error';

import { ApiErrorDto } from '../../shared/dtos/errors.dto';

type ErrorClass = Type<BaseError<unknown>> & {
  code: string;
  message: string;
  status: number;
};

type ReferenceObject = {
  $ref: string;
};

type SchemaObject = Record<string, unknown>;

type SwaggerOptions = {
  access: boolean;
  description: string;
  metaModel?: Type;
  title: string;
};

const envelopeAllOf = (model: Type, metaModel?: Type): (ReferenceObject | SchemaObject)[] => {
  const allOf: (ReferenceObject | SchemaObject)[] = [
    {
      properties: {
        data: { $ref: getSchemaPath(model) },
      },
    },
  ];

  if (metaModel) {
    allOf.push({
      oneOf: [{ $ref: getSchemaPath(metaModel) }, { type: 'null' }],
    });
  }

  return allOf;
};

export const ApiOk = (
  model: Type,
  { access, description, metaModel, title }: SwaggerOptions,
): ClassDecorator & MethodDecorator => {
  const summary = `${title}${access ? ' 🔒' : ''}`;

  return applyDecorators(
    access ? ApiBearerAuth('access-token') : ApiBearerAuth('none'),
    ApiOperation({ summary }),
    ApiOkResponse({
      description,
      schema: {
        allOf: envelopeAllOf(model, metaModel),
      },
    }),
  );
};

export const ApiCreated = (
  model: Type,
  { access, description, title }: Omit<SwaggerOptions, 'metaModel'>,
): ClassDecorator & MethodDecorator => {
  const summary = `${title}${access ? ' 🔒' : ''}`;

  return applyDecorators(
    access ? ApiBearerAuth('access-token') : ApiBearerAuth('none'),
    ApiOperation({ summary }),
    ApiCreatedResponse({
      description,
      schema: {
        allOf: envelopeAllOf(model),
      },
    }),
  );
};

export const ApiErrors = (...errors: ErrorClass[]): ClassDecorator & MethodDecorator => {
  const responses = errors.map((ErrorCtor) => {
    const { status } = ErrorCtor;

    return ApiResponse({
      description: `${ErrorCtor.code}: ${ErrorCtor.message}`,
      schema: {
        allOf: [
          { $ref: getSchemaPath(ApiErrorDto) },
          {
            properties: {
              code: { example: ErrorCtor.code },
              message: { example: ErrorCtor.message },
              status: { example: ErrorCtor.status },
            },
          },
        ],
      },
      status,
    });
  });

  return applyDecorators(...responses);
};
