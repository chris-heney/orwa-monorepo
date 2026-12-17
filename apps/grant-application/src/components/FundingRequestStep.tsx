import { useEffect } from "react";
import { useFormContext } from "react-hook-form";
import { useGetProjects } from "../data/API";
import { MultiSelect } from "./_components/MultiSelectInput";
import { IProject } from "../types/types";
import { TextAreaInput } from "./_components/TextAreaInput";
import { SelectInput } from "./_components/SelectInput";
import FormSection from "./_components/FormSection";
import StepShell from "./_components/StepShell";
import Loading from "./Loading";
import { ValidationHighlight } from "../helpers/validationHighlight";

const FundingRequestStep = () => {
  const { data: wastewaterProjects, isLoading } = useGetProjects();
  const { watch, setValue, getValues } = useFormContext();
  const drinking_or_wastewater = watch("drinking_or_wastewater") ?? "Drinking Water";
  const selectedProjects = watch("selected_projects") ?? [];

  // Check if "Other" is selected
  const isOtherSelected = selectedProjects.some((projectId: string) => {
    const project = (wastewaterProjects as unknown as IProject[])?.find(
      (project) => project.id.toString() === projectId
    );
    return project && project.name === "Other Describe (1)";
  });

  // The Describe box disappears when "Other" is deselected, but its text
  // would still be submitted and shown to the committee with no way for the
  // applicant to remove it (Pittsburg #20355). Clear it with the selection.
  useEffect(() => {
    if (isLoading || isOtherSelected) return;
    if ((getValues("other_describe") ?? "") !== "") {
      setValue("other_describe", "", { shouldDirty: true });
    }
  }, [isLoading, isOtherSelected, getValues, setValue]);

  return isLoading ? (
    <Loading />
  ) : (
    <StepShell
      title="Funding Request"
      description="Choose the system type and select all projects that apply. Separate applications are required for drinking water vs wastewater."
    >
      <ValidationHighlight field="funding">
        <FormSection title="Project selection">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="col-span-1">
            <SelectInput
              source="drinking_or_wastewater"
              label="Type of System"
              options={[
                { value: "Drinking Water", label: "Drinking Water" },
                { value: "Wastewater", label: "Wastewater" },
              ]}
              required
              helperText="Utilities applying for both drinking water and wastewater projects must submit separate applications for each."
            />
          </div>
          <div className="col-span-1">
            {isLoading && (
              <div className="mb-6">
                <label className="block mb-1 text-left text-sm font-bold">
                  Loading projects...
                </label>
                <div className="animate-pulse bg-gray-200 h-10 rounded-md"></div>
              </div>
            )}
            {drinking_or_wastewater === "Drinking Water" && !isLoading && (
              <MultiSelect
                key="drinkingWaterProjects" // Added unique key based on the type
                name="selected_projects"
                label="Select Drinking Water Projects"
                options={
                  (wastewaterProjects as unknown as IProject[])?.filter(
                    (project) =>
                      project.classification === "Drinking Water" &&
                      project.name !== "Other Describe (5)" &&
                      project.name !== "Other Describe (10)"
                  )?.sort((a,b) => {
                    if (a.name < b.name) {
                      return -1;
                    }
                    if (a.name > b.name) {
                      return 1;
                    }
                    return 0;
                  })?.map((project: IProject) => ({
                    value: project.id.toString(),
                    label: project.name === "Other Describe (1)" ? "Other" : project.name,
                  })) ?? []
                }
                required
                helperText="Select all drinking water projects that apply. Each project must be accompanied by bid proposals showing the total project cost."
              />
            )}
            {drinking_or_wastewater === "Wastewater" && !isLoading && (
              <MultiSelect
                key="wastewaterProjects" // Added unique key based on the type
                name="selected_projects"
                label="Select Wastewater Projects"
                options={
                  (wastewaterProjects as unknown as IProject[])?.filter(
                    (project) =>
                      project.classification === "Wastewater" &&
                      project.name !== "Other Describe (5)" &&
                      project.name !== "Other Describe (10)"
                  )?.sort((a,b) => {
                    if (a.name < b.name) {
                      return -1;
                    }
                    if (a.name > b.name) {
                      return 1;
                    }
                    return 0;
                  })?.map((project: IProject) => ({
                    value: project.id.toString(),
                    label: project.name === "Other Describe (1)" ? "Other" : project.name,
                  })) ?? []
                }
                required
                helperText="Select all wastewater projects that apply. Each project must be accompanied by bid proposals showing the total project cost."
              />
            )}
          </div>
          {isOtherSelected && (
            <div className="col-span-full">
              <TextAreaInput
                name="other_describe"
                label="Describe"
                helperText="Describe the proposed project"
                required
                maxCharCount={650}
              />
            </div>
          )}
        </div>
        </FormSection>
      </ValidationHighlight>
    </StepShell>
  );
};

export default FundingRequestStep;