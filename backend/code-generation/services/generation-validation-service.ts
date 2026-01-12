import { WebSocket } from "ws";
import { ProjectStateService } from "../../project-state/project-state-service";
import { ProjectStateRepository } from "../../project-state/repository";
import { ArtifactRepository, getArtifactRepository } from "../repositories/artifact-repository";
import { validatePromptCategory } from "../../architecture/feature-extractor";

interface ValidationResult {
  isValid: boolean;
  errorType?: 'missing_fields' | 'mode_locked' | 'artifacts_exist' | 'invalid_category';
  errorMessage?: string;
  data?: any;
}

export class GenerationValidationService {
  private projectStateService: ProjectStateService;
  private artifactRepository: ArtifactRepository;

  constructor() {
    this.projectStateService = new ProjectStateService(
      new ProjectStateRepository()
    );
    this.artifactRepository = getArtifactRepository();
  }

  async validateGenerationRequest(
    projectId: string | undefined,
    prompt: string | undefined,
    ws: WebSocket
  ): Promise<ValidationResult> {
    // Initial request validation
    if (!projectId || !prompt) {
      return {
        isValid: false,
        errorType: 'missing_fields',
        errorMessage: "Missing required fields: projectId and prompt",
      };
    }

    // Project State Gatekeeping Validation
    const projectState = await this.projectStateService.getProjectStateById(projectId);

    if (projectState) {
      // Check 1: If mode is already ONE_TO_N, reject
      if (projectState.mode_locked === 'ONE_TO_N') {
        return {
          isValid: false,
          errorType: 'mode_locked',
          errorMessage: "Project has already been generated. Create a new project for a fresh start.",
          data: { currentMode: projectState.mode_locked }
        };
      }

      // Check 2: If artifacts already exist, reject
      const artifactCount = await this.artifactRepository.countByProjectStateId(projectId);

      if (artifactCount > 0) {
        return {
          isValid: false,
          errorType: 'artifacts_exist',
          errorMessage: "Project already has generated files. Create a new project to start fresh.",
          data: { artifactCount }
        };
      }
    }

    // Prompt Category Validation
    const categoryValidation = validatePromptCategory(prompt);
    if (!categoryValidation.valid) {
      return {
        isValid: false,
        errorType: 'invalid_category',
        errorMessage: categoryValidation.error,
        data: {
          supportedCategories: categoryValidation.supportedCategories,
        },
      };
    }

    // All validations passed
    return {
      isValid: true,
    };
  }
}

// Singleton instance
let instance: GenerationValidationService | null = null;

export function getGenerationValidationService(): GenerationValidationService {
  if (!instance) {
    instance = new GenerationValidationService();
  }
  return instance;
}