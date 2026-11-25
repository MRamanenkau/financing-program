import type { Type } from '@nestjs/common';

import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiResponse, getSchemaPath } from '@nestjs/swagger';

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

export const ApiOk = (
  model: Type,
  { access, description, metaModel, title }: SwaggerOptions,
): ClassDecorator & MethodDecorator => {
  const summary = `${title}${access ? ' 🔒' : ''}`;

  const metaSchema = metaModel
    ? {
        oneOf: [{ $ref: getSchemaPath(metaModel) }, { type: 'null' }],
      }
    : null;

  const allOf: (ReferenceObject | SchemaObject)[] = [
    {
      properties: {
        data: { $ref: getSchemaPath(model) },
      },
    },
  ];

  if (metaSchema) {
    allOf.push(metaSchema);
  }

  return applyDecorators(
    access ? ApiBearerAuth('access-token') : ApiBearerAuth('none'),
    ApiOperation({ summary }),
    ApiOkResponse({
      description,
      schema: {
        allOf,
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
