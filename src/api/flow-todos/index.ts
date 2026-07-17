import { client } from '@/api/client';
import type { FlowTodoItemRead } from '@kineticflux/shared-dto/flow-todos/dto/flow-todo-item-read.dto';
import type { FlowTodoKindENUM } from '@kineticflux/shared-dto/enums/flowTodoKind.enum';

export type { FlowTodoItemRead };

export interface CreateFlowTodoBody {
  text: string;
  kind: FlowTodoKindENUM;
}

export interface UpdateFlowTodoBody {
  text?: string;
  kind?: FlowTodoKindENUM;
  sortOrder?: number;
  completed?: boolean;
}

const base = (orgId: string, flowId: string) => `/organizations/${orgId}/flows/${flowId}/todos`;

export async function getFlowTodos(orgId: string, flowId: string): Promise<FlowTodoItemRead[]> {
  const res = await client.get<FlowTodoItemRead[]>(base(orgId, flowId));
  return res.data;
}

export async function createFlowTodo(orgId: string, flowId: string, body: CreateFlowTodoBody): Promise<FlowTodoItemRead> {
  const res = await client.post<FlowTodoItemRead>(base(orgId, flowId), body);
  return res.data;
}

export async function updateFlowTodo(orgId: string, flowId: string, flowTodoItemId: string, body: UpdateFlowTodoBody): Promise<FlowTodoItemRead> {
  const res = await client.patch<FlowTodoItemRead>(`${base(orgId, flowId)}/${flowTodoItemId}`, body);
  return res.data;
}

export async function deleteFlowTodo(orgId: string, flowId: string, flowTodoItemId: string): Promise<void> {
  await client.delete(`${base(orgId, flowId)}/${flowTodoItemId}`);
}
